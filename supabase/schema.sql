-- 在 Supabase 的 SQL Editor 中整段粘贴并运行(可重复运行)

create extension if not exists pgcrypto;

create table if not exists students (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  grade text default '',
  school text default '',
  parent_name text default '',
  parent_contact text default '',
  share_token text not null unique default encode(gen_random_bytes(18), 'hex'),
  created_at timestamptz default now()
);

create table if not exists courses (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  type text not null check (type in ('class','one_on_one')),
  unit_price numeric not null default 0,   -- 默认每课时单价
  created_at timestamptz default now()
);

create table if not exists course_students (
  course_id uuid references courses(id) on delete cascade,
  student_id uuid references students(id) on delete cascade,
  primary key (course_id, student_id)
);

create table if not exists sessions (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references courses(id) on delete cascade,
  start_at timestamptz not null,
  end_at timestamptz not null,
  status text not null default 'planned' check (status in ('planned','done','cancelled')),
  content text default '',          -- 本节课讲了什么(文字)
  homework text default '',         -- 布置的作业
  homework_checked boolean not null default false,
  created_at timestamptz default now()
);

create table if not exists attendance (
  session_id uuid references sessions(id) on delete cascade,
  student_id uuid references students(id) on delete cascade,
  status text not null check (status in ('present','leave','absent')),
  hours numeric not null default 0,     -- 到课时扣除的课时,否则为 0
  homework_status text default '',      -- '', done, partial, undone (上次作业完成情况)
  primary key (session_id, student_id)
);

-- 课时包:每次购买一条,保留当时单价
create table if not exists packages (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references students(id) on delete cascade,
  type text not null check (type in ('class','one_on_one')),
  hours numeric not null,
  unit_price numeric not null default 0,
  amount numeric not null default 0,    -- 实收金额(可与 单价×课时 不同)
  paid_on date not null default current_date,
  expires_on date,
  note text default '',
  created_at timestamptz default now()
);

create table if not exists knowledge_nodes (
  id uuid primary key default gen_random_uuid(),
  parent_id uuid references knowledge_nodes(id) on delete cascade,
  title text not null,
  sort int not null default 0,
  created_at timestamptz default now()
);

create table if not exists session_nodes (
  session_id uuid references sessions(id) on delete cascade,
  node_id uuid references knowledge_nodes(id) on delete cascade,
  primary key (session_id, node_id)
);

create table if not exists materials (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  kind text not null check (kind in ('handout','exercise','courseware')),
  grade text default '',
  tags text default '',
  file_path text,
  file_name text,
  created_at timestamptz default now()
);

create table if not exists material_nodes (
  material_id uuid references materials(id) on delete cascade,
  node_id uuid references knowledge_nodes(id) on delete cascade,
  primary key (material_id, node_id)
);

create table if not exists session_materials (
  session_id uuid references sessions(id) on delete cascade,
  material_id uuid references materials(id) on delete cascade,
  primary key (session_id, material_id)
);

create table if not exists decks (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  items jsonb not null default '[]',   -- [{"front":"...","back":"..."}]
  created_at timestamptz default now()
);

-- 行级安全:只有登录用户(你)可以读写
do $$
declare t text;
begin
  foreach t in array array['students','courses','course_students','sessions','attendance','packages',
    'knowledge_nodes','session_nodes','materials','material_nodes','session_materials','decks']
  loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists owner_all on %I', t);
    execute format('create policy owner_all on %I for all to authenticated using (true) with check (true)', t);
  end loop;
end $$;

-- 只对登录用户(你)开放数据表访问;未登录的访客(anon)不能直接读表
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;

-- 家长只读页面:凭学生专属 token 取得该学生的有限信息(不含金额与单价、作业完成情况)
create or replace function parent_view(p_token text) returns json
language plpgsql security definer set search_path = public as $$
declare s students; result json;
begin
  select * into s from students where share_token = p_token;
  if not found then return null; end if;
  select json_build_object(
    'name', s.name,
    'balance', json_build_object(
      'class', coalesce((select sum(hours) from packages where student_id=s.id and type='class'),0)
             - coalesce((select sum(a.hours) from attendance a join sessions x on x.id=a.session_id join courses c on c.id=x.course_id where a.student_id=s.id and c.type='class'),0),
      'one_on_one', coalesce((select sum(hours) from packages where student_id=s.id and type='one_on_one'),0)
             - coalesce((select sum(a.hours) from attendance a join sessions x on x.id=a.session_id join courses c on c.id=x.course_id where a.student_id=s.id and c.type='one_on_one'),0)
    ),
    'sessions', coalesce((
      select json_agg(r order by r.start_at desc) from (
        select x.start_at, x.end_at, c.name as course, a.status, x.content, x.homework,
          coalesce((select json_agg(k.title) from session_nodes sn join knowledge_nodes k on k.id=sn.node_id where sn.session_id=x.id),'[]'::json) as topics
        from attendance a join sessions x on x.id=a.session_id join courses c on c.id=x.course_id
        where a.student_id=s.id and x.status='done'
      ) r), '[]'::json)
  ) into result;
  return result;
end $$;
-- 家长链接功能已停用:未登录访客不能调用
revoke execute on function parent_view(text) from public, anon;
grant execute on function parent_view(text) to authenticated;

-- 重置某学生的家长链接
create or replace function reset_share_token(p_student uuid) returns text
language sql security invoker as $$
  update students set share_token = encode(gen_random_bytes(18), 'hex') where id = p_student returning share_token;
$$;

-- 文件存储桶(私有)
insert into storage.buckets (id, name, public) values ('materials','materials', false) on conflict do nothing;
drop policy if exists materials_owner on storage.objects;
create policy materials_owner on storage.objects for all to authenticated
  using (bucket_id = 'materials') with check (bucket_id = 'materials');

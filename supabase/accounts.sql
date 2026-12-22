-- 多账号与权限:在 Supabase 的 SQL Editor 中整段运行一次(在 schema.sql 之后)
-- 角色:admin(管理员,全部权限) / parent(家长,只能通过 parent_overview() 查看自己孩子的信息)

-- 1. 账号资料表
create table if not exists profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  username text not null unique,
  role text not null check (role in ('admin','parent')),
  created_at timestamptz default now()
);

create table if not exists parent_students (
  user_id uuid references profiles(user_id) on delete cascade,
  student_id uuid references students(id) on delete cascade,
  primary key (user_id, student_id)
);

-- 2. 把你现有的账号设为管理员(必须先于下面的权限收紧)
insert into profiles (user_id, username, role)
select id, 'hit_wenbo', 'admin' from auth.users where email = 'hit_wenbo@163.com'
on conflict (user_id) do update set role = 'admin';

-- 保险:找不到管理员就中止,避免把自己锁在外面
do $$
begin
  if not exists (select 1 from profiles where role = 'admin') then
    raise exception '没有找到管理员账号,请检查上面的邮箱是否和 Authentication → Users 里的一致';
  end if;
end $$;

-- 3. 判断当前登录者是否管理员
create or replace function is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where user_id = auth.uid() and role = 'admin');
$$;
grant execute on function is_admin() to authenticated;

-- 4. 权限:数据表只允许管理员读写;家长不能直接访问任何业务表
do $$
declare t text;
begin
  foreach t in array array['students','courses','course_students','sessions','attendance','packages',
    'knowledge_nodes','session_nodes','materials','material_nodes','session_materials','decks']
  loop
    execute format('drop policy if exists owner_all on %I', t);
    execute format('drop policy if exists admin_all on %I', t);
    execute format('create policy admin_all on %I for all to authenticated using (is_admin()) with check (is_admin())', t);
  end loop;
end $$;

alter table profiles enable row level security;
alter table parent_students enable row level security;
drop policy if exists profiles_self on profiles;
create policy profiles_self on profiles for select to authenticated using (user_id = auth.uid() or is_admin());
drop policy if exists ps_admin on parent_students;
create policy ps_admin on parent_students for select to authenticated using (is_admin());

grant select on profiles, parent_students to authenticated;
grant all on all tables in schema public to service_role;

-- 5. 讲义文件:只有管理员能读写
drop policy if exists materials_owner on storage.objects;
drop policy if exists materials_admin on storage.objects;
create policy materials_admin on storage.objects for all to authenticated
  using (bucket_id = 'materials' and is_admin()) with check (bucket_id = 'materials' and is_admin());

-- 6. 停用旧的家长链接方式
drop function if exists parent_view(text);
drop function if exists reset_share_token(uuid);

-- 7. 家长只读入口:只返回自己名下孩子的信息,不含金额、单价、作业完成情况
create or replace function parent_overview() returns json
language plpgsql stable security definer set search_path = public as $$
declare result json;
begin
  select coalesce(json_agg(t.item order by t.item->>'name'), '[]'::json) into result from (
    select json_build_object(
      'student_id', s.id,
      'name', s.name,
      'grade', s.grade,
      'balance', json_build_object(
        'class',
          coalesce((select sum(hours) from packages where student_id = s.id and type = 'class'), 0)
          - coalesce((select sum(a.hours) from attendance a join sessions x on x.id = a.session_id
                      join courses c on c.id = x.course_id where a.student_id = s.id and c.type = 'class'), 0),
        'one_on_one',
          coalesce((select sum(hours) from packages where student_id = s.id and type = 'one_on_one'), 0)
          - coalesce((select sum(a.hours) from attendance a join sessions x on x.id = a.session_id
                      join courses c on c.id = x.course_id where a.student_id = s.id and c.type = 'one_on_one'), 0)
      ),
      'packages', coalesce((
        select json_agg(json_build_object('paid_on', p.paid_on, 'type', p.type, 'hours', p.hours, 'expires_on', p.expires_on)
                        order by p.paid_on desc)
        from packages p where p.student_id = s.id), '[]'::json),
      'courses', coalesce((
        select json_agg(json_build_object(
          'name', c.name, 'type', c.type,
          'done', (select count(*) from sessions x where x.course_id = c.id and x.status = 'done'),
          'total', (select count(*) from sessions x where x.course_id = c.id and x.status <> 'cancelled'),
          'upcoming', coalesce((
            select json_agg(json_build_object('start_at', u.start_at, 'end_at', u.end_at) order by u.start_at)
            from (select start_at, end_at from sessions
                  where course_id = c.id and status = 'planned' and start_at >= now()
                  order by start_at limit 3) u), '[]'::json)
        ))
        from course_students cs join courses c on c.id = cs.course_id where cs.student_id = s.id), '[]'::json),
      'sessions', coalesce((
        select json_agg(r order by r.start_at desc) from (
          select x.start_at, x.end_at, c.name as course, a.status, x.content, x.homework,
                 coalesce((select json_agg(k.title) from session_nodes sn
                           join knowledge_nodes k on k.id = sn.node_id where sn.session_id = x.id), '[]'::json) as topics
          from attendance a join sessions x on x.id = a.session_id join courses c on c.id = x.course_id
          where a.student_id = s.id and x.status = 'done'
        ) r), '[]'::json)
    ) as item
    from students s join parent_students ps on ps.student_id = s.id
    where ps.user_id = auth.uid()
  ) t;
  return result;
end $$;
revoke execute on function parent_overview() from public, anon;
grant execute on function parent_overview() to authenticated;

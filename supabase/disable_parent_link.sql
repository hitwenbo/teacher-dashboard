-- 停用家长链接:在 Supabase SQL Editor 运行一次即可
revoke execute on function parent_view(text) from public, anon;

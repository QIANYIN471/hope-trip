-- 由 Supabase Auth 身分自動填入旅行建立者。
-- RLS policy 仍會驗證 created_by = auth.uid()。

begin;

alter table public.trips
  alter column created_by set default auth.uid();

commit;

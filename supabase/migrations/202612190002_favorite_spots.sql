-- 好碰遊 2026-12-19 收藏景點庫
-- 社群星星收藏存 post_favorites（個人頁「我的收藏」、排行程「從收藏加入」）。
-- 表在初始 schema 已存在，這裡重申建表/索引/權限/RLS，確保整份合併 SQL 跑完一定開通。
-- 可重複執行（已併入合併 SQL 第十四段）。

begin;

create table if not exists public.post_favorites (
  post_id uuid not null references public.public_posts(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);
create index if not exists post_favorites_user_idx on public.post_favorites(user_id);
create index if not exists post_favorites_user_created_idx
  on public.post_favorites(user_id, created_at desc);

alter table public.post_favorites enable row level security;
grant select, insert, delete on table public.post_favorites to authenticated;

drop policy if exists "post_favorites_select_self" on public.post_favorites;
create policy "post_favorites_select_self" on public.post_favorites for select to authenticated
  using (user_id = (select auth.uid()));
drop policy if exists "post_favorites_insert_self" on public.post_favorites;
create policy "post_favorites_insert_self" on public.post_favorites for insert to authenticated
  with check (user_id = (select auth.uid()));
drop policy if exists "post_favorites_delete_self" on public.post_favorites;
create policy "post_favorites_delete_self" on public.post_favorites for delete to authenticated
  using (user_id = (select auth.uid()));

commit;

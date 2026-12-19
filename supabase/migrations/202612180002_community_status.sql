-- 社群五項＋旅行狀態流程＋自我介紹（可重複執行）
begin;

-- 旅行狀態：planned 未開始 / ongoing 進行中 / ended 已結束
alter table public.trips add column if not exists status text not null default 'planned';
alter table public.trips add column if not exists ended_at timestamptz;
alter table public.trips drop constraint if exists trips_status_check;
alter table public.trips add constraint trips_status_check check (status in ('planned','ongoing','ended'));
-- 舊旅行依日期推算預設（只填還沒被手動改過的 planned）
update public.trips set status = 'ended', ended_at = coalesce(ended_at, now())
  where status = 'planned' and end_date is not null and end_date < current_date;
update public.trips set status = 'ongoing'
  where status = 'planned' and start_date is not null and end_date is not null
    and start_date <= current_date and end_date >= current_date;

-- 自我介紹
alter table public.profiles add column if not exists bio text not null default '';
alter table public.profiles drop constraint if exists profiles_bio_check;
alter table public.profiles add constraint profiles_bio_check check (char_length(bio) <= 200);
grant select (bio) on table public.profiles to anon, authenticated;
grant update (bio) on table public.profiles to authenticated;

-- 社群貼文：多圖、地點座標、分類
alter table public.public_posts add column if not exists image_urls text[] not null default '{}';
alter table public.public_posts add column if not exists latitude double precision;
alter table public.public_posts add column if not exists longitude double precision;
alter table public.public_posts add column if not exists category text not null default '景點';
alter table public.public_posts drop constraint if exists public_posts_image_urls_check;
alter table public.public_posts add constraint public_posts_image_urls_check
  check (coalesce(array_length(image_urls, 1), 0) <= 6);
grant select (image_urls, latitude, longitude, category) on table public.public_posts to anon, authenticated;

-- 社群貼文圖片 bucket（公開讀、本人寫自己的資料夾、15MB）
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('post-images', 'post-images', true, 15728640,
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif'])
on conflict (id) do update
  set public = excluded.public, file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;
drop policy if exists "post_images_public_read" on storage.objects;
create policy "post_images_public_read" on storage.objects for select
  using (bucket_id = 'post-images');
drop policy if exists "post_images_insert_own" on storage.objects;
create policy "post_images_insert_own" on storage.objects for insert to authenticated
  with check (bucket_id = 'post-images' and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists "post_images_delete_own" on storage.objects;
create policy "post_images_delete_own" on storage.objects for delete to authenticated
  using (bucket_id = 'post-images' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- 社群反應
create table if not exists public.post_reactions (
  post_id uuid not null references public.public_posts(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  emoji text not null check (emoji in ('❤️','👍','😂','😮','🎉')),
  created_at timestamptz not null default now(),
  primary key (post_id, user_id, emoji)
);
alter table public.post_reactions enable row level security;
grant select on table public.post_reactions to anon, authenticated;
grant insert, delete on table public.post_reactions to authenticated;
drop policy if exists "post_reactions_read_all" on public.post_reactions;
create policy "post_reactions_read_all" on public.post_reactions for select to anon, authenticated using (true);
drop policy if exists "post_reactions_insert_self" on public.post_reactions;
create policy "post_reactions_insert_self" on public.post_reactions for insert to authenticated
  with check (user_id = (select auth.uid()));
drop policy if exists "post_reactions_delete_self" on public.post_reactions;
create policy "post_reactions_delete_self" on public.post_reactions for delete to authenticated
  using (user_id = (select auth.uid()));

-- 社群留言
create table if not exists public.post_comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.public_posts(id) on delete cascade,
  author_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  content text not null check (char_length(content) between 1 and 1000),
  created_at timestamptz not null default now()
);
create index if not exists post_comments_post_idx on public.post_comments(post_id, created_at);
alter table public.post_comments enable row level security;
grant select on table public.post_comments to anon, authenticated;
grant insert, delete on table public.post_comments to authenticated;
drop policy if exists "post_comments_read_all" on public.post_comments;
create policy "post_comments_read_all" on public.post_comments for select to anon, authenticated using (true);
drop policy if exists "post_comments_insert_author" on public.post_comments;
create policy "post_comments_insert_author" on public.post_comments for insert to authenticated
  with check (author_id = (select auth.uid()));
drop policy if exists "post_comments_delete_author" on public.post_comments;
create policy "post_comments_delete_author" on public.post_comments for delete to authenticated
  using (author_id = (select auth.uid()));

commit;

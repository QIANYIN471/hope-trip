-- 好碰遊 2026-12-19 大更新
-- 社群編輯/屏蔽/檢舉/追蹤、共享旅行模板、打包清單、預算、日記照片、
-- 相簿說明編輯、取消邀請。可重複執行（已併入合併 SQL 第十三段）。

begin;

-- 1. 新欄位 ----------------------------------------------------
alter table public.trips
  add column if not exists budget_twd integer
  check (budget_twd is null or budget_twd between 0 and 100000000);
alter table public.diary_entries
  add column if not exists photo_url text;
alter table public.public_posts
  add column if not exists region text not null default ''
  check (char_length(region) <= 60);
grant select (region) on table public.public_posts to anon, authenticated;

-- 相簿照片說明：上傳者本人可改 caption（其他欄位不開放 update）
grant update (caption) on table public.photos to authenticated;
drop policy if exists "photos_owner_update_caption" on public.photos;
create policy "photos_owner_update_caption" on public.photos for update to authenticated
  using (uploaded_by = (select auth.uid()))
  with check (uploaded_by = (select auth.uid()));

-- 2. 屏蔽貼文（只影響自己看不到） ------------------------------
create table if not exists public.hidden_posts (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  post_id uuid not null references public.public_posts(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, post_id)
);
alter table public.hidden_posts enable row level security;
grant select, insert, delete on table public.hidden_posts to authenticated;
drop policy if exists "hidden_posts_self" on public.hidden_posts;
create policy "hidden_posts_self" on public.hidden_posts for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- 3. 檢舉貼文（記錄原因；只有檢舉者自己看得到自己的檢舉） ------
create table if not exists public.post_reports (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.public_posts(id) on delete cascade,
  reporter_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  reason text not null check (char_length(reason) between 1 and 500),
  created_at timestamptz not null default now(),
  unique (post_id, reporter_id)
);
alter table public.post_reports enable row level security;
grant select, insert, delete on table public.post_reports to authenticated;
drop policy if exists "post_reports_self" on public.post_reports;
create policy "post_reports_self" on public.post_reports for all to authenticated
  using (reporter_id = (select auth.uid()))
  with check (reporter_id = (select auth.uid()));

-- 4. 追蹤作者 --------------------------------------------------
create table if not exists public.user_follows (
  follower_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  followee_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (follower_id, followee_id),
  check (follower_id <> followee_id)
);
alter table public.user_follows enable row level security;
grant select, insert, delete on table public.user_follows to authenticated;
drop policy if exists "user_follows_self" on public.user_follows;
create policy "user_follows_self" on public.user_follows for all to authenticated
  using (follower_id = (select auth.uid()))
  with check (follower_id = (select auth.uid()));

-- 5. 社群共享旅行模板 ------------------------------------------
create table if not exists public.shared_templates (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 100),
  destination text not null default '' check (char_length(destination) <= 160),
  description text not null default '' check (char_length(description) <= 2000),
  icon text not null default '🧳',
  cover_style text not null default 'gradient:mint',
  cover_url text,
  days integer not null default 1 check (days between 1 and 60),
  spots jsonb not null default '[]'::jsonb check (jsonb_typeof(spots) = 'array'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.shared_templates enable row level security;
grant select on table public.shared_templates to anon, authenticated;
grant insert, update, delete on table public.shared_templates to authenticated;
drop policy if exists "shared_templates_read_all" on public.shared_templates;
create policy "shared_templates_read_all" on public.shared_templates for select to anon, authenticated using (true);
drop policy if exists "shared_templates_insert_author" on public.shared_templates;
create policy "shared_templates_insert_author" on public.shared_templates for insert to authenticated
  with check (author_id = (select auth.uid()));
drop policy if exists "shared_templates_update_author" on public.shared_templates;
create policy "shared_templates_update_author" on public.shared_templates for update to authenticated
  using (author_id = (select auth.uid()))
  with check (author_id = (select auth.uid()));
drop policy if exists "shared_templates_delete_author" on public.shared_templates;
create policy "shared_templates_delete_author" on public.shared_templates for delete to authenticated
  using (author_id = (select auth.uid()));

-- 6. 打包清單（旅行成員共用） ----------------------------------
create table if not exists public.packing_items (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips(id) on delete cascade,
  label text not null check (char_length(label) between 1 and 120),
  checked boolean not null default false,
  created_by uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.packing_items enable row level security;
grant select, insert, update, delete on table public.packing_items to authenticated;
drop policy if exists "packing_items_members" on public.packing_items;
drop policy if exists "packing_items_select" on public.packing_items;
create policy "packing_items_select" on public.packing_items for select to authenticated
  using (public.is_trip_member(trip_id));
drop policy if exists "packing_items_insert" on public.packing_items;
create policy "packing_items_insert" on public.packing_items for insert to authenticated
  with check (public.is_trip_member(trip_id) and created_by = (select auth.uid()));
drop policy if exists "packing_items_update" on public.packing_items;
create policy "packing_items_update" on public.packing_items for update to authenticated
  using (public.is_trip_member(trip_id))
  with check (public.is_trip_member(trip_id));
drop policy if exists "packing_items_delete" on public.packing_items;
create policy "packing_items_delete" on public.packing_items for delete to authenticated
  using (public.is_trip_member(trip_id));

-- 7. 取消邀請：只有發出邀請的管理者能取消自己的 pending 邀請 ---
create or replace function public.cancel_trip_invitation(p_invitation_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  update public.trip_invitations ti
     set status = 'revoked', updated_at = now()
   where ti.id = p_invitation_id
     and ti.status = 'pending'
     and ti.created_by = (select auth.uid())
     and public.is_trip_owner(ti.trip_id);
  get diagnostics v_count = row_count;
  return v_count > 0;
end;
$$;
revoke execute on function public.cancel_trip_invitation(uuid) from public, anon;
grant execute on function public.cancel_trip_invitation(uuid) to authenticated;

commit;

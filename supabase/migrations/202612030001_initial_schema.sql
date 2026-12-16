-- 好碰遊初始資料庫架構
-- 在 Supabase SQL Editor 執行。所有旅行私有資料都以 trip_members 做 RLS 隔離。

create extension if not exists pgcrypto with schema extensions;

-- 任何有 updated_at 的資料被修改時，自動更新時間。
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default '旅伴' check (char_length(display_name) between 1 and 60),
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.trips (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 100),
  destination text not null default '' check (char_length(destination) <= 160),
  description text not null default '' check (char_length(description) <= 2000),
  cover_url text,
  start_date date,
  end_date date,
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint trips_dates_valid check (end_date is null or start_date is null or end_date >= start_date)
);

create table if not exists public.trip_members (
  trip_id uuid not null references public.trips(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'member' check (role in ('owner', 'member')),
  joined_at timestamptz not null default now(),
  primary key (trip_id, user_id)
);

-- Security definer helpers avoid recursive RLS lookups on trip_members.
create or replace function public.is_trip_member(target_trip_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.trip_members tm
    where tm.trip_id = target_trip_id and tm.user_id = (select auth.uid())
  );
$$;

create or replace function public.is_trip_owner(target_trip_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.trip_members tm
    where tm.trip_id = target_trip_id
      and tm.user_id = (select auth.uid())
      and tm.role = 'owner'
  );
$$;

create or replace function public.is_trip_member_user(target_trip_id uuid, target_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.trip_members tm
    where tm.trip_id = target_trip_id and tm.user_id = target_user_id
  );
$$;

create or replace function public.can_view_profile(target_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select target_user_id = (select auth.uid()) or exists (
    select 1
    from public.trip_members mine
    join public.trip_members theirs on theirs.trip_id = mine.trip_id
    where mine.user_id = (select auth.uid()) and theirs.user_id = target_user_id
  );
$$;

grant execute on function public.is_trip_member(uuid) to authenticated;
grant execute on function public.is_trip_owner(uuid) to authenticated;
grant execute on function public.is_trip_member_user(uuid, uuid) to authenticated;
grant execute on function public.can_view_profile(uuid) to authenticated;

-- 新帳號註冊後自動建立個人資料。
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name)
  values (
    new.id,
    coalesce(nullif(new.raw_user_meta_data ->> 'display_name', ''), split_part(coalesce(new.email, '旅伴'), '@', 1))
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- 建立旅行時，建立者自動成為 owner。
create or replace function public.add_trip_owner()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.trip_members (trip_id, user_id, role)
  values (new.id, new.created_by, 'owner')
  on conflict (trip_id, user_id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_trip_created_add_owner on public.trips;
create trigger on_trip_created_add_owner
  after insert on public.trips
  for each row execute procedure public.add_trip_owner();

create table if not exists public.trip_invitations (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips(id) on delete cascade,
  invite_code text not null unique default upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10)),
  created_by uuid not null references auth.users(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'revoked')),
  expires_at timestamptz default (now() + interval '14 days'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.itinerary_items (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 160),
  visit_date date not null,
  start_time time,
  end_time time,
  address text not null default '' check (char_length(address) <= 500),
  latitude double precision check (latitude is null or latitude between -90 and 90),
  longitude double precision check (longitude is null or longitude between -180 and 180),
  notes text not null default '' check (char_length(notes) <= 4000),
  image_url text,
  sort_order integer not null default 0,
  created_by uuid not null default auth.uid() references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint itinerary_times_valid check (end_time is null or start_time is null or end_time >= start_time)
);

create table if not exists public.expenses (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 160),
  amount_twd integer not null check (amount_twd > 0),
  category text not null default 'other' check (category in ('food', 'transport', 'lodging', 'tickets', 'shopping', 'other')),
  payer_id uuid not null references auth.users(id) on delete restrict,
  spent_on date not null default current_date,
  notes text not null default '' check (char_length(notes) <= 2000),
  split_method text not null default 'equal' check (split_method in ('equal', 'custom')),
  created_by uuid not null default auth.uid() references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.expense_shares (
  id uuid primary key default gen_random_uuid(),
  expense_id uuid not null references public.expenses(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  share_amount_twd integer not null check (share_amount_twd >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (expense_id, user_id)
);

create table if not exists public.photos (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips(id) on delete cascade,
  uploaded_by uuid not null default auth.uid() references auth.users(id) on delete restrict,
  storage_path text not null unique,
  caption text not null default '' check (char_length(caption) <= 1000),
  taken_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.diary_entries (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips(id) on delete cascade,
  entry_date date not null,
  title text not null check (char_length(title) between 1 and 160),
  content text not null default '' check (char_length(content) <= 12000),
  photo_ids uuid[] not null default '{}',
  created_by uuid not null default auth.uid() references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (trip_id, entry_date)
);

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips(id) on delete cascade,
  sender_id uuid not null default auth.uid() references auth.users(id) on delete restrict,
  content text not null check (char_length(content) between 1 and 4000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.public_posts (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  place_name text not null check (char_length(place_name) between 1 and 160),
  description text not null default '' check (char_length(description) <= 4000),
  address text not null default '' check (char_length(address) <= 500),
  image_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.post_favorites (
  post_id uuid not null references public.public_posts(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);

-- 查詢與旅行關聯資料時會使用的索引。
create index if not exists trip_members_user_id_idx on public.trip_members(user_id);
create index if not exists trip_invitations_trip_id_idx on public.trip_invitations(trip_id);
create index if not exists itinerary_trip_day_order_idx on public.itinerary_items(trip_id, visit_date, sort_order);
create index if not exists expenses_trip_date_idx on public.expenses(trip_id, spent_on desc);
create index if not exists expense_shares_user_id_idx on public.expense_shares(user_id);
create index if not exists photos_trip_created_idx on public.photos(trip_id, created_at desc);
create index if not exists diary_trip_date_idx on public.diary_entries(trip_id, entry_date desc);
create index if not exists messages_trip_created_idx on public.messages(trip_id, created_at);
create index if not exists public_posts_created_idx on public.public_posts(created_at desc);
create index if not exists post_favorites_user_idx on public.post_favorites(user_id);

-- 更新時間 triggers。
do $$
declare table_name text;
begin
  foreach table_name in array array[
    'profiles', 'trips', 'trip_invitations', 'itinerary_items', 'expenses',
    'expense_shares', 'photos', 'diary_entries', 'messages', 'public_posts'
  ] loop
    execute format('drop trigger if exists set_updated_at on public.%I', table_name);
    execute format('create trigger set_updated_at before update on public.%I for each row execute procedure public.set_updated_at()', table_name);
  end loop;
end;
$$;

-- 旅行邀請碼加入流程。只有已登入使用者可以接受未過期的邀請。
create or replace function public.accept_trip_invitation(code text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare invitation public.trip_invitations%rowtype;
begin
  if (select auth.uid()) is null then
    raise exception '請先登入再接受旅行邀請';
  end if;

  select * into invitation
  from public.trip_invitations ti
  where upper(ti.invite_code) = upper(trim(code))
    and ti.status = 'pending'
    and (ti.expires_at is null or ti.expires_at > now())
  for update;

  if not found then
    raise exception '邀請代碼不存在、已使用或已過期';
  end if;

  insert into public.trip_members (trip_id, user_id, role)
  values (invitation.trip_id, (select auth.uid()), 'member')
  on conflict (trip_id, user_id) do nothing;

  update public.trip_invitations set status = 'accepted' where id = invitation.id;
  return invitation.trip_id;
end;
$$;
grant execute on function public.accept_trip_invitation(text) to authenticated;

-- Enable Row Level Security on every application table.
alter table public.profiles enable row level security;
alter table public.trips enable row level security;
alter table public.trip_members enable row level security;
alter table public.trip_invitations enable row level security;
alter table public.itinerary_items enable row level security;
alter table public.expenses enable row level security;
alter table public.expense_shares enable row level security;
alter table public.photos enable row level security;
alter table public.diary_entries enable row level security;
alter table public.messages enable row level security;
alter table public.public_posts enable row level security;
alter table public.post_favorites enable row level security;

-- Profiles: users see themselves and people who share a trip; edit only their own profile.
drop policy if exists "profiles_select_self_or_tripmates" on public.profiles;
create policy "profiles_select_self_or_tripmates" on public.profiles for select to authenticated
  using (public.can_view_profile(id));
drop policy if exists "profiles_update_self" on public.profiles;
create policy "profiles_update_self" on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- Trips: members can read, only owner can edit/delete; authenticated user can create own.
drop policy if exists "trips_select_members" on public.trips;
create policy "trips_select_members" on public.trips for select to authenticated
  using (public.is_trip_member(id));
drop policy if exists "trips_insert_creator" on public.trips;
create policy "trips_insert_creator" on public.trips for insert to authenticated
  with check (created_by = (select auth.uid()));
drop policy if exists "trips_update_owner" on public.trips;
create policy "trips_update_owner" on public.trips for update to authenticated
  using (public.is_trip_owner(id)) with check (public.is_trip_owner(id));
drop policy if exists "trips_delete_owner" on public.trips;
create policy "trips_delete_owner" on public.trips for delete to authenticated
  using (public.is_trip_owner(id));

-- Memberships: members see the roster; owners manage membership; a user may leave.
drop policy if exists "trip_members_select_members" on public.trip_members;
create policy "trip_members_select_members" on public.trip_members for select to authenticated
  using (public.is_trip_member(trip_id));
drop policy if exists "trip_members_insert_owner" on public.trip_members;
create policy "trip_members_insert_owner" on public.trip_members for insert to authenticated
  with check (public.is_trip_owner(trip_id));
drop policy if exists "trip_members_update_owner" on public.trip_members;
create policy "trip_members_update_owner" on public.trip_members for update to authenticated
  using (public.is_trip_owner(trip_id)) with check (public.is_trip_owner(trip_id));
drop policy if exists "trip_members_delete_owner_or_self" on public.trip_members;
create policy "trip_members_delete_owner_or_self" on public.trip_members for delete to authenticated
  using (public.is_trip_owner(trip_id) or user_id = (select auth.uid()));

-- Invitations: only trip owners can create, inspect, revoke, or delete invite codes.
drop policy if exists "trip_invitations_owner_all" on public.trip_invitations;
create policy "trip_invitations_owner_all" on public.trip_invitations for all to authenticated
  using (public.is_trip_owner(trip_id)) with check (public.is_trip_owner(trip_id));

-- All trip content below is readable and editable by a trip member.
drop policy if exists "itinerary_members_all" on public.itinerary_items;
create policy "itinerary_members_all" on public.itinerary_items for all to authenticated
  using (public.is_trip_member(trip_id)) with check (public.is_trip_member(trip_id));
drop policy if exists "expenses_members_all" on public.expenses;
create policy "expenses_members_all" on public.expenses for all to authenticated
  using (public.is_trip_member(trip_id))
  with check (public.is_trip_member(trip_id) and public.is_trip_member_user(trip_id, payer_id));
drop policy if exists "expense_shares_members_all" on public.expense_shares;
create policy "expense_shares_members_all" on public.expense_shares for all to authenticated
  using (exists (select 1 from public.expenses e where e.id = expense_id and public.is_trip_member(e.trip_id)))
  with check (exists (
    select 1 from public.expenses e
    where e.id = expense_id
      and public.is_trip_member(e.trip_id)
      and public.is_trip_member_user(e.trip_id, user_id)
  ));
drop policy if exists "photos_members_select_insert" on public.photos;
create policy "photos_members_select_insert" on public.photos for select to authenticated
  using (public.is_trip_member(trip_id));
drop policy if exists "photos_members_insert" on public.photos;
create policy "photos_members_insert" on public.photos for insert to authenticated
  with check (public.is_trip_member(trip_id) and uploaded_by = (select auth.uid()));
drop policy if exists "photos_owner_delete" on public.photos;
create policy "photos_owner_delete" on public.photos for delete to authenticated
  using (uploaded_by = (select auth.uid()) and public.is_trip_member(trip_id));
drop policy if exists "diary_members_all" on public.diary_entries;
create policy "diary_members_all" on public.diary_entries for all to authenticated
  using (public.is_trip_member(trip_id)) with check (public.is_trip_member(trip_id));
drop policy if exists "messages_members_select_insert" on public.messages;
create policy "messages_members_select_insert" on public.messages for select to authenticated
  using (public.is_trip_member(trip_id));
drop policy if exists "messages_members_insert" on public.messages;
create policy "messages_members_insert" on public.messages for insert to authenticated
  with check (public.is_trip_member(trip_id) and sender_id = (select auth.uid()));
drop policy if exists "messages_sender_delete" on public.messages;
create policy "messages_sender_delete" on public.messages for delete to authenticated
  using (sender_id = (select auth.uid()) and public.is_trip_member(trip_id));

-- Public community posts are visible to everyone; only the author edits or deletes their post.
drop policy if exists "public_posts_read_all" on public.public_posts;
create policy "public_posts_read_all" on public.public_posts for select to anon, authenticated using (true);
drop policy if exists "public_posts_insert_author" on public.public_posts;
create policy "public_posts_insert_author" on public.public_posts for insert to authenticated
  with check (author_id = (select auth.uid()));
drop policy if exists "public_posts_update_author" on public.public_posts;
create policy "public_posts_update_author" on public.public_posts for update to authenticated
  using (author_id = (select auth.uid())) with check (author_id = (select auth.uid()));
drop policy if exists "public_posts_delete_author" on public.public_posts;
create policy "public_posts_delete_author" on public.public_posts for delete to authenticated
  using (author_id = (select auth.uid()));

-- A signed-in user can view and manage only their own favorites.
drop policy if exists "post_favorites_select_self" on public.post_favorites;
create policy "post_favorites_select_self" on public.post_favorites for select to authenticated
  using (user_id = (select auth.uid()));
drop policy if exists "post_favorites_insert_self" on public.post_favorites;
create policy "post_favorites_insert_self" on public.post_favorites for insert to authenticated
  with check (user_id = (select auth.uid()));
drop policy if exists "post_favorites_delete_self" on public.post_favorites;
create policy "post_favorites_delete_self" on public.post_favorites for delete to authenticated
  using (user_id = (select auth.uid()));

-- Private trip photo storage. The object path format is: <trip UUID>/<user UUID>/<filename>.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('trip-photos', 'trip-photos', false, 10485760, array['image/jpeg','image/png','image/webp','image/heic'])
on conflict (id) do nothing;

drop policy if exists "trip_photo_objects_member_read" on storage.objects;
create policy "trip_photo_objects_member_read" on storage.objects for select to authenticated
  using (bucket_id = 'trip-photos' and public.is_trip_member((storage.foldername(name))[1]::uuid));
drop policy if exists "trip_photo_objects_member_upload" on storage.objects;
create policy "trip_photo_objects_member_upload" on storage.objects for insert to authenticated
  with check (
    bucket_id = 'trip-photos'
    and (storage.foldername(name))[2] = (select auth.uid())::text
    and public.is_trip_member((storage.foldername(name))[1]::uuid)
  );
drop policy if exists "trip_photo_objects_owner_delete" on storage.objects;
create policy "trip_photo_objects_owner_delete" on storage.objects for delete to authenticated
  using (
    bucket_id = 'trip-photos'
    and (storage.foldername(name))[2] = (select auth.uid())::text
    and public.is_trip_member((storage.foldername(name))[1]::uuid)
  );

-- Enable Realtime for collaborative travel content where supported.
do $$
declare table_name text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach table_name in array array['itinerary_items', 'expenses', 'messages', 'photos', 'diary_entries'] loop
      if not exists (
        select 1 from pg_publication_tables
        where pubname = 'supabase_realtime'
          and schemaname = 'public'
          and tablename = table_name
      ) then
        execute format('alter publication supabase_realtime add table public.%I', table_name);
      end if;
    end loop;
  end if;
end;
$$;

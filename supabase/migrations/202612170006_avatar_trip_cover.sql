-- 好碰遊：頭像上傳＋旅行背景圖上傳
-- profiles.avatar_url 與 trips.cover_url 欄位已存在，本檔新增兩個 Storage bucket 與政策。
-- avatars：公開讀取（頭像會出現在聊天/成員/社群），路徑 <user UUID>/<檔名>，只有本人可寫/刪。
-- trip-covers：公開讀取（封面會出現在旅行卡/回顧），路徑 <trip UUID>/<檔名>，
--   只有該旅行管理者可上傳/更換/刪除。
-- 可重複執行。

begin;

-- cover_style 允許 custom:upload（自己上傳的背景圖，網址存在 cover_url）
do $$
declare
  constraint_name text;
begin
  select conname into constraint_name
  from pg_constraint
  where conrelid = 'public.trips'::regclass
    and contype = 'c'
    and pg_get_constraintdef(oid) ilike '%cover_style%';
  if constraint_name is not null then
    execute format('alter table public.trips drop constraint %I', constraint_name);
  end if;
end $$;

alter table public.trips
  add constraint trips_cover_style_check
  check (cover_style ~ '^(gradient|photo):[a-z-]+$' or cover_style = 'custom:upload');

comment on column public.trips.cover_style is '封面背景代碼：gradient:* 漸層、photo:* 範例圖、custom:upload 自己上傳（網址在 cover_url）';
comment on column public.trips.cover_url is '自己上傳的旅行背景圖公開網址（cover_style = custom:upload 時使用）';
comment on column public.profiles.avatar_url is '頭像公開網址（avatars bucket）';

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', true, 2097152,
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('trip-covers', 'trip-covers', true, 2097152,
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- avatars：任何人可讀（公開 bucket），只有本人可寫入/更新/刪除自己的資料夾
drop policy if exists "avatars_public_read" on storage.objects;
create policy "avatars_public_read" on storage.objects for select
  using (bucket_id = 'avatars');

drop policy if exists "avatars_owner_insert" on storage.objects;
create policy "avatars_owner_insert" on storage.objects for insert to authenticated
  with check (
    bucket_id = 'avatars'
    and name ~ '^[0-9a-fA-F-]{36}/[^/]+$'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "avatars_owner_update" on storage.objects;
create policy "avatars_owner_update" on storage.objects for update to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  )
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "avatars_owner_delete" on storage.objects;
create policy "avatars_owner_delete" on storage.objects for delete to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

-- trip-covers：任何人可讀（公開 bucket），只有該旅行管理者可寫入/更新/刪除
drop policy if exists "trip_covers_public_read" on storage.objects;
create policy "trip_covers_public_read" on storage.objects for select
  using (bucket_id = 'trip-covers');

drop policy if exists "trip_covers_owner_insert" on storage.objects;
create policy "trip_covers_owner_insert" on storage.objects for insert to authenticated
  with check (
    bucket_id = 'trip-covers'
    and name ~ '^[0-9a-fA-F-]{36}/[^/]+$'
    and public.is_trip_owner((storage.foldername(name))[1]::uuid)
  );

drop policy if exists "trip_covers_owner_update" on storage.objects;
create policy "trip_covers_owner_update" on storage.objects for update to authenticated
  using (
    bucket_id = 'trip-covers'
    and name ~ '^[0-9a-fA-F-]{36}/[^/]+$'
    and public.is_trip_owner((storage.foldername(name))[1]::uuid)
  )
  with check (
    bucket_id = 'trip-covers'
    and name ~ '^[0-9a-fA-F-]{36}/[^/]+$'
    and public.is_trip_owner((storage.foldername(name))[1]::uuid)
  );

drop policy if exists "trip_covers_owner_delete" on storage.objects;
create policy "trip_covers_owner_delete" on storage.objects for delete to authenticated
  using (
    bucket_id = 'trip-covers'
    and name ~ '^[0-9a-fA-F-]{36}/[^/]+$'
    and public.is_trip_owner((storage.foldername(name))[1]::uuid)
  );

commit;

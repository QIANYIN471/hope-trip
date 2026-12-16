-- 好碰遊 階段0 資安補強
-- 在 Supabase SQL Editor 執行（或 supabase db push）。
-- 只新增權限與收緊政策，不修改既有資料表結構與舊 migration。

begin;

-- ============================================================
-- 1. 最小權限 table grants
--    RLS 決定「能碰哪些列」，grant 決定「能不能碰這張表」，
--    兩者都要有。先前只有 trips／trip_members／profiles 等
--    少數表有 grant，階段1 前端接雲端時會直接被擋。
--    anon 只保留公開貼文的欄位讀取（既有設定），其餘一律登入者。
-- ============================================================

revoke all on table
  public.profiles,
  public.trips,
  public.trip_members,
  public.itinerary_items,
  public.expenses,
  public.expense_shares,
  public.photos,
  public.diary_entries,
  public.messages,
  public.post_favorites
from public, anon;

grant select (id, display_name, avatar_url), update (display_name, avatar_url)
  on table public.profiles to authenticated;

grant select, insert, update, delete
  on table public.trips to authenticated;

grant select, insert, update, delete
  on table public.trip_members to authenticated;

grant select, insert, update, delete
  on table public.itinerary_items to authenticated;

grant select, insert, update, delete
  on table public.expenses to authenticated;

grant select, insert, update, delete
  on table public.expense_shares to authenticated;

-- 照片只能新增與刪除自己的，不開放 update（RLS 也沒有 update 政策）。
grant select, insert, delete
  on table public.photos to authenticated;

grant select, insert, update, delete
  on table public.diary_entries to authenticated;

-- 訊息只能新增與刪除自己的，不開放 update（RLS 也沒有 update 政策）。
grant select, insert, delete
  on table public.messages to authenticated;

-- 公開貼文：讀取維持既有欄位限制，寫入只給登入者（RLS 限制作者本人）。
revoke insert, update, delete on table public.public_posts from public, anon;
grant insert, update, delete on table public.public_posts to authenticated;

grant select, insert, delete
  on table public.post_favorites to authenticated;

-- ============================================================
-- 2. 防 created_by 偽造
--    原政策只檢查「是旅行成員」，成員可以把行程／支出／日記的
--    created_by 填成別人的 UUID。改為：新增時 created_by 必須是
--    自己；之後用 trigger 鎖住 created_by 不可更改。
--    成員共同編輯（例如日記）的行為維持不變。
--    （messages.sender_id 與 photos.uploaded_by 原本就有此檢查。）
-- ============================================================

create or replace function public.prevent_created_by_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.created_by is distinct from old.created_by then
    raise exception 'created_by 不可更改';
  end if;
  return new;
end;
$$;
revoke execute on function public.prevent_created_by_change() from public, anon, authenticated;

drop trigger if exists prevent_created_by_change on public.itinerary_items;
create trigger prevent_created_by_change
  before update on public.itinerary_items
  for each row execute procedure public.prevent_created_by_change();

drop trigger if exists prevent_created_by_change on public.expenses;
create trigger prevent_created_by_change
  before update on public.expenses
  for each row execute procedure public.prevent_created_by_change();

drop trigger if exists prevent_created_by_change on public.diary_entries;
create trigger prevent_created_by_change
  before update on public.diary_entries
  for each row execute procedure public.prevent_created_by_change();

drop policy if exists "itinerary_members_all" on public.itinerary_items;
create policy "itinerary_members_select" on public.itinerary_items for select to authenticated
  using (public.is_trip_member(trip_id));
create policy "itinerary_members_insert" on public.itinerary_items for insert to authenticated
  with check (public.is_trip_member(trip_id) and created_by = (select auth.uid()));
create policy "itinerary_members_update" on public.itinerary_items for update to authenticated
  using (public.is_trip_member(trip_id))
  with check (public.is_trip_member(trip_id));
create policy "itinerary_members_delete" on public.itinerary_items for delete to authenticated
  using (public.is_trip_member(trip_id));

drop policy if exists "expenses_members_all" on public.expenses;
create policy "expenses_members_select" on public.expenses for select to authenticated
  using (public.is_trip_member(trip_id));
create policy "expenses_members_insert" on public.expenses for insert to authenticated
  with check (
    public.is_trip_member(trip_id)
    and public.is_trip_member_user(trip_id, payer_id)
    and created_by = (select auth.uid())
  );
create policy "expenses_members_update" on public.expenses for update to authenticated
  using (public.is_trip_member(trip_id))
  with check (
    public.is_trip_member(trip_id)
    and public.is_trip_member_user(trip_id, payer_id)
  );
create policy "expenses_members_delete" on public.expenses for delete to authenticated
  using (public.is_trip_member(trip_id));

drop policy if exists "diary_members_all" on public.diary_entries;
create policy "diary_members_select" on public.diary_entries for select to authenticated
  using (public.is_trip_member(trip_id));
create policy "diary_members_insert" on public.diary_entries for insert to authenticated
  with check (public.is_trip_member(trip_id) and created_by = (select auth.uid()));
create policy "diary_members_update" on public.diary_entries for update to authenticated
  using (public.is_trip_member(trip_id))
  with check (public.is_trip_member(trip_id));
create policy "diary_members_delete" on public.diary_entries for delete to authenticated
  using (public.is_trip_member(trip_id));

-- ============================================================
-- 3. Storage 路徑安全檢查
--    原政策直接把路徑第一段 cast 成 uuid，格式不對時會丟例外
--    而不是單純拒絕。先用 regex 確認格式再 cast。
-- ============================================================

drop policy if exists "trip_photo_objects_member_read" on storage.objects;
create policy "trip_photo_objects_member_read" on storage.objects for select to authenticated
  using (
    bucket_id = 'trip-photos'
    and (storage.foldername(name))[1] ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
    and public.is_trip_member((storage.foldername(name))[1]::uuid)
  );

drop policy if exists "trip_photo_objects_member_upload" on storage.objects;
create policy "trip_photo_objects_member_upload" on storage.objects for insert to authenticated
  with check (
    bucket_id = 'trip-photos'
    and (storage.foldername(name))[1] ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
    and (storage.foldername(name))[2] = (select auth.uid())::text
    and public.is_trip_member((storage.foldername(name))[1]::uuid)
  );

drop policy if exists "trip_photo_objects_owner_delete" on storage.objects;
create policy "trip_photo_objects_owner_delete" on storage.objects for delete to authenticated
  using (
    bucket_id = 'trip-photos'
    and (storage.foldername(name))[1] ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
    and (storage.foldername(name))[2] = (select auth.uid())::text
    and public.is_trip_member((storage.foldername(name))[1]::uuid)
  );

-- ============================================================
-- 4. 金額上限（避免異常大額資料污染分帳）
-- ============================================================

alter table public.expenses
  drop constraint if exists expenses_amount_sane;
alter table public.expenses
  add constraint expenses_amount_sane
  check (amount_twd between 1 and 10000000);

alter table public.expense_shares
  drop constraint if exists expense_shares_amount_sane;
alter table public.expense_shares
  add constraint expense_shares_amount_sane
  check (share_amount_twd between 0 and 10000000);

commit;

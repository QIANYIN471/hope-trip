-- ============================================================
-- 好碰遊 HOPE TRIP：雲端功能開通 SQL（一次貼上執行就好）
-- ============================================================
-- 做法：Supabase 左邊選 SQL Editor → New query → 把這整份貼上 → 按 Run。
-- 內容依序包含：階段0安全強化 → 階段2聊天/相簿/社群 → 邀請朋友/婉拒 → 旅行標誌與背景 → 聊天室進階功能 → 頭像/背景上傳 → 旅行設置/刪除 → 必備五項權限。
-- 可重複執行：重跑不會弄壞資料（各段都有 if exists / on conflict 保護）。
-- 前置：專案已執行過最初的建表 migration（20261203 開頭與 20261207 開頭），
--       也就是登入、建立旅行本來就能用的狀態。
-- ============================================================


-- ------------------------------------------------------------
-- 第一段：階段0 安全強化（給雲端行程/記帳/日記/相簿/聊天讀寫權限）
-- （原檔 202612160001_stage0_security_hardening.sql）
-- ------------------------------------------------------------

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
drop policy if exists "itinerary_members_select" on public.itinerary_items;
create policy "itinerary_members_select" on public.itinerary_items for select to authenticated
  using (public.is_trip_member(trip_id));
drop policy if exists "itinerary_members_insert" on public.itinerary_items;
create policy "itinerary_members_insert" on public.itinerary_items for insert to authenticated
  with check (public.is_trip_member(trip_id) and created_by = (select auth.uid()));
drop policy if exists "itinerary_members_update" on public.itinerary_items;
create policy "itinerary_members_update" on public.itinerary_items for update to authenticated
  using (public.is_trip_member(trip_id))
  with check (public.is_trip_member(trip_id));
drop policy if exists "itinerary_members_delete" on public.itinerary_items;
create policy "itinerary_members_delete" on public.itinerary_items for delete to authenticated
  using (public.is_trip_member(trip_id));

drop policy if exists "expenses_members_all" on public.expenses;
drop policy if exists "expenses_members_select" on public.expenses;
create policy "expenses_members_select" on public.expenses for select to authenticated
  using (public.is_trip_member(trip_id));
drop policy if exists "expenses_members_insert" on public.expenses;
create policy "expenses_members_insert" on public.expenses for insert to authenticated
  with check (
    public.is_trip_member(trip_id)
    and public.is_trip_member_user(trip_id, payer_id)
    and created_by = (select auth.uid())
  );
drop policy if exists "expenses_members_update" on public.expenses;
create policy "expenses_members_update" on public.expenses for update to authenticated
  using (public.is_trip_member(trip_id))
  with check (
    public.is_trip_member(trip_id)
    and public.is_trip_member_user(trip_id, payer_id)
  );
drop policy if exists "expenses_members_delete" on public.expenses;
create policy "expenses_members_delete" on public.expenses for delete to authenticated
  using (public.is_trip_member(trip_id));

drop policy if exists "diary_members_all" on public.diary_entries;
drop policy if exists "diary_members_select" on public.diary_entries;
create policy "diary_members_select" on public.diary_entries for select to authenticated
  using (public.is_trip_member(trip_id));
drop policy if exists "diary_members_insert" on public.diary_entries;
create policy "diary_members_insert" on public.diary_entries for insert to authenticated
  with check (public.is_trip_member(trip_id) and created_by = (select auth.uid()));
drop policy if exists "diary_members_update" on public.diary_entries;
create policy "diary_members_update" on public.diary_entries for update to authenticated
  using (public.is_trip_member(trip_id))
  with check (public.is_trip_member(trip_id));
drop policy if exists "diary_members_delete" on public.diary_entries;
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


-- ------------------------------------------------------------
-- 第二段：階段2 聊天/相簿/社群補強
-- （原檔 202612170001_stage2_chat_album_community.sql）
-- ------------------------------------------------------------

-- 好碰遊 階段2：聊天／相簿／社群雲端化補強
-- 在 Supabase SQL Editor 執行（或 supabase db push）。可重複執行。
-- 前置：已執行先前全部 migration，特別是 202612160001_stage0_security_hardening.sql。
--
-- 背景：
-- - messages / photos 已在初始 migration 加入 supabase_realtime publication，
--   trip-photos 私有 bucket 與 storage policies 也已建立，本檔只做補強確認。
-- - bucket 原本不允許 GIF，前端相簿支援 JPG/PNG/WebP/GIF，這裡補上。
-- - public_posts 的 author_id 原本不在 select grant 內，登入者看不到作者是誰，
--   這裡只開放給 authenticated（anon 仍看不到 author_id）。

begin;

-- 1. 相簿 bucket：補 GIF、確認私有與大小上限（前端另限每張 2MB）
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('trip-photos', 'trip-photos', false, 2097152,
        array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/heic'])
on conflict (id) do update
  set public = false,
      file_size_limit = 2097152,
      allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/heic'];

-- 2. 社群貼文作者：只給登入者讀 author_id（用來顯示作者暱稱）
grant select (author_id) on table public.public_posts to authenticated;

-- 3. Realtime：確認聊天、相簿、社群貼文都在 publication 內（即時更新）
do $$
declare table_name text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach table_name in array array['messages', 'photos', 'public_posts'] loop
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

commit;


-- ------------------------------------------------------------
-- 第三段：邀請尚未註冊的朋友＋小鈴鐺接受/婉拒
-- （原檔 202612170003_invite_unregistered_and_decline.sql）
-- ------------------------------------------------------------

-- 好碰遊：邀請尚未註冊的朋友（以 Email 待領）＋婉拒邀請
-- 請在 Supabase SQL Editor 執行（需先執行 202612070001 與階段0/階段2 migration）。
-- 權限模型不變：只有旅行管理者可建立邀請；受邀者只能處理寄給自己帳號/Email 的邀請。

begin;

alter table public.trip_invitations
  drop constraint if exists trip_invitations_status_check;
alter table public.trip_invitations
  add constraint trip_invitations_status_check
  check (status in ('pending', 'accepted', 'declined', 'revoked', 'expired'));

create unique index if not exists trip_invitations_one_pending_per_trip_email_idx
  on public.trip_invitations (trip_id, lower(invitee_email))
  where status = 'pending' and invitee_email is not null;

-- 管理者依 email 建立邀請；對方尚未註冊也可以先建立，註冊登入後在通知中領取。
create or replace function public.create_trip_invitation(p_trip_id uuid, p_invitee_email text)
returns table (invitation_id uuid, invitee_email text, invitee_name text, invitation_status text, expires_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
declare
  normalized_email text;
  target_user_id uuid;
  target_name text;
  existing_invitation public.trip_invitations%rowtype;
  new_invitation_id uuid;
  new_invitation_expires_at timestamptz;
begin
  if (select auth.uid()) is null then
    raise exception '請先登入再邀請旅伴';
  end if;
  if not public.is_trip_owner(p_trip_id) then
    raise exception '只有旅行管理者可以邀請旅伴';
  end if;

  perform 1 from public.trips t where t.id = p_trip_id for update;

  normalized_email := lower(btrim(coalesce(p_invitee_email, '')));
  if normalized_email = '' or length(normalized_email) > 320
     or normalized_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then
    raise exception '請輸入正確的電子郵件格式';
  end if;

  select u.id into target_user_id
  from auth.users u
  where lower(u.email) = normalized_email
  limit 1;

  if target_user_id is not null and target_user_id = (select auth.uid()) then
    raise exception '這是你自己的帳號，不需要邀請自己';
  end if;
  if target_user_id is not null and exists (
    select 1 from public.trip_members tm
    where tm.trip_id = p_trip_id and tm.user_id = target_user_id
  ) then
    raise exception '這位旅伴已經加入這趟旅行';
  end if;

  update public.trip_invitations ti
  set status = 'expired'
  where ti.trip_id = p_trip_id
    and lower(ti.invitee_email) = normalized_email
    and ti.status = 'pending'
    and ti.expires_at is not null
    and ti.expires_at <= now();

  select ti.* into existing_invitation
  from public.trip_invitations ti
  where ti.trip_id = p_trip_id
    and lower(ti.invitee_email) = normalized_email
    and ti.status = 'pending'
    and (ti.expires_at is null or ti.expires_at > now())
  order by ti.created_at desc
  limit 1
  for update;

  if target_user_id is not null then
    select coalesce(nullif(btrim(p.display_name), ''), '旅伴') into target_name
    from public.profiles p where p.id = target_user_id;
  end if;
  target_name := coalesce(target_name, '尚未註冊的朋友');

  if existing_invitation.id is not null then
    if existing_invitation.invitee_user_id is null and target_user_id is not null then
      update public.trip_invitations set invitee_user_id = target_user_id where id = existing_invitation.id;
    end if;
    return query select existing_invitation.id, normalized_email, target_name,
      existing_invitation.status, existing_invitation.expires_at;
    return;
  end if;

  insert into public.trip_invitations as created_invitation
    (trip_id, invitee_email, invitee_user_id, created_by, status, expires_at)
  values
    (p_trip_id, normalized_email, target_user_id, (select auth.uid()), 'pending', now() + interval '14 days')
  returning created_invitation.id, created_invitation.expires_at into new_invitation_id, new_invitation_expires_at;

  return query select new_invitation_id, normalized_email, target_name, 'pending'::text, new_invitation_expires_at;
end;
$$;

-- 管理者待接受名單：包含尚未註冊（invitee_user_id 為 null）的邀請。
create or replace function public.list_trip_invitations_for_owner(p_trip_id uuid)
returns table (invitation_id uuid, invitee_email text, invitee_name text, created_at timestamptz, expires_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then
    raise exception '請先登入';
  end if;
  if not public.is_trip_owner(p_trip_id) then
    raise exception '只有旅行管理者可以查看邀請名單';
  end if;

  return query
  select ti.id, ti.invitee_email,
    coalesce(nullif(btrim(p.display_name), ''), '尚未註冊的朋友'), ti.created_at, ti.expires_at
  from public.trip_invitations ti
  left join public.profiles p on p.id = ti.invitee_user_id
  where ti.trip_id = p_trip_id
    and ti.status = 'pending'
    and ti.invitee_email is not null
    and (ti.expires_at is null or ti.expires_at > now())
  order by ti.created_at desc;
end;
$$;

-- 登入者收到寄給自己帳號或自己 Email 的邀請（註冊前建立的也算）。
create or replace function public.list_my_trip_invitations()
returns table (
  invitation_id uuid,
  trip_id uuid,
  trip_name text,
  destination text,
  owner_name text,
  created_at timestamptz,
  expires_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  my_email text;
begin
  if (select auth.uid()) is null then
    raise exception '請先登入查看旅行邀請';
  end if;
  select lower(u.email) into my_email from auth.users u where u.id = (select auth.uid());

  return query
  select ti.id, ti.trip_id, t.name, t.destination,
    coalesce(nullif(btrim(owner_profile.display_name), ''), '旅行管理者'),
    ti.created_at, ti.expires_at
  from public.trip_invitations ti
  join public.trips t on t.id = ti.trip_id
  left join public.profiles owner_profile on owner_profile.id = ti.created_by
  where (ti.invitee_user_id = (select auth.uid())
      or (my_email is not null and lower(ti.invitee_email) = my_email))
    and ti.status = 'pending'
    and (ti.expires_at is null or ti.expires_at > now())
  order by ti.created_at desc;
end;
$$;

-- 接受：帳號或 Email 符合即可；接受時把 invitee_user_id 補上。
create or replace function public.accept_trip_invitation_by_id(p_invitation_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  invitation public.trip_invitations%rowtype;
  my_email text;
begin
  if (select auth.uid()) is null then
    raise exception '請先登入再接受旅行邀請';
  end if;
  select lower(u.email) into my_email from auth.users u where u.id = (select auth.uid());

  select ti.* into invitation
  from public.trip_invitations ti
  where ti.id = p_invitation_id
    and (ti.invitee_user_id = (select auth.uid())
      or (my_email is not null and lower(ti.invitee_email) = my_email))
    and ti.status = 'pending'
  for update;

  if not found then
    raise exception '找不到寄給目前帳號的有效邀請，或邀請已經處理';
  end if;
  if invitation.expires_at is not null and invitation.expires_at <= now() then
    raise exception '這份旅行邀請已過期，請聯絡管理者重新邀請';
  end if;

  insert into public.trip_members (trip_id, user_id, role)
  values (invitation.trip_id, (select auth.uid()), 'member')
  on conflict (trip_id, user_id) do nothing;

  update public.trip_invitations
  set status = 'accepted', invitee_user_id = (select auth.uid())
  where id = invitation.id;

  return invitation.trip_id;
end;
$$;

-- 婉拒：只有受邀者本人可以婉拒寄給自己的邀請。
create or replace function public.decline_trip_invitation_by_id(p_invitation_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  invitation public.trip_invitations%rowtype;
  my_email text;
begin
  if (select auth.uid()) is null then
    raise exception '請先登入再處理旅行邀請';
  end if;
  select lower(u.email) into my_email from auth.users u where u.id = (select auth.uid());

  select ti.* into invitation
  from public.trip_invitations ti
  where ti.id = p_invitation_id
    and (ti.invitee_user_id = (select auth.uid())
      or (my_email is not null and lower(ti.invitee_email) = my_email))
    and ti.status = 'pending'
  for update;

  if not found then
    raise exception '找不到寄給目前帳號的有效邀請，或邀請已經處理';
  end if;

  update public.trip_invitations
  set status = 'declined', invitee_user_id = coalesce(invitee_user_id, (select auth.uid()))
  where id = invitation.id;

  return invitation.trip_id;
end;
$$;

revoke execute on function public.create_trip_invitation(uuid, text) from public, anon;
revoke execute on function public.list_trip_invitations_for_owner(uuid) from public, anon;
revoke execute on function public.list_my_trip_invitations() from public, anon;
revoke execute on function public.accept_trip_invitation_by_id(uuid) from public, anon;
revoke execute on function public.decline_trip_invitation_by_id(uuid) from public, anon;
grant execute on function public.create_trip_invitation(uuid, text) to authenticated;
grant execute on function public.list_trip_invitations_for_owner(uuid) to authenticated;
grant execute on function public.list_my_trip_invitations() to authenticated;
grant execute on function public.accept_trip_invitation_by_id(uuid) to authenticated;
grant execute on function public.decline_trip_invitation_by_id(uuid) to authenticated;


-- ------------------------------------------------------------
-- 第四段：旅行標誌（emoji）與封面背景
-- （原檔 202612170004_trip_icon_cover.sql）
-- ------------------------------------------------------------

alter table public.trips
  add column if not exists icon text not null default '🧳'
    check (char_length(icon) between 1 and 16),
  add column if not exists cover_style text not null default 'gradient:mint'
    check (cover_style ~ '^(gradient|photo):[a-z-]+$');

comment on column public.trips.icon is '旅行標誌 emoji（建立旅行時選）';
comment on column public.trips.cover_style is '封面背景代碼：gradient:* 漸層或 photo:* 範例圖';


-- ------------------------------------------------------------
-- 第五段：聊天室進階功能（相片／語音／位置／反應／回覆／編輯）
-- （原檔 202612170005_chat_features.sql）
-- ------------------------------------------------------------

alter table public.messages
  add column if not exists type text not null default 'text'
    check (type in ('text', 'image', 'audio', 'location')),
  add column if not exists attachment_path text,
  add column if not exists latitude double precision
    check (latitude is null or latitude between -90 and 90),
  add column if not exists longitude double precision
    check (longitude is null or longitude between -180 and 180),
  add column if not exists audio_seconds integer
    check (audio_seconds is null or audio_seconds between 1 and 600),
  add column if not exists reply_to uuid references public.messages(id) on delete set null,
  add column if not exists edited_at timestamptz;

-- 相片／語音／位置訊息可以沒有文字內容
alter table public.messages alter column content set default '';
alter table public.messages drop constraint if exists messages_content_check;
alter table public.messages add constraint messages_content_check
  check (char_length(content) <= 4000);

-- 編輯自己的訊息（刪除政策初始 migration 已有）
drop policy if exists "messages_sender_update" on public.messages;
create policy "messages_sender_update" on public.messages for update to authenticated
  using (sender_id = (select auth.uid()) and public.is_trip_member(trip_id))
  with check (sender_id = (select auth.uid()) and public.is_trip_member(trip_id));

-- 訊息反應
create table if not exists public.message_reactions (
  message_id uuid not null references public.messages(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  emoji text not null check (char_length(emoji) between 1 and 16),
  created_at timestamptz not null default now(),
  primary key (message_id, user_id, emoji)
);
alter table public.message_reactions enable row level security;
revoke all on table public.message_reactions from public, anon;
grant select, insert, delete on table public.message_reactions to authenticated;

drop policy if exists "message_reactions_member_select" on public.message_reactions;
create policy "message_reactions_member_select" on public.message_reactions for select to authenticated
  using (exists (
    select 1 from public.messages m
    where m.id = message_id and public.is_trip_member(m.trip_id)
  ));
drop policy if exists "message_reactions_insert_self" on public.message_reactions;
create policy "message_reactions_insert_self" on public.message_reactions for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.messages m
      where m.id = message_id and public.is_trip_member(m.trip_id)
    )
  );
drop policy if exists "message_reactions_delete_self" on public.message_reactions;
create policy "message_reactions_delete_self" on public.message_reactions for delete to authenticated
  using (user_id = (select auth.uid()));

-- 聊天附件私有 bucket（相片 2MB 由前端限制；bucket 上限 5MB 容納語音）
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('trip-chat', 'trip-chat', false, 5242880, array[
  'image/jpeg', 'image/png', 'image/webp', 'image/gif',
  'audio/webm', 'audio/mp4', 'audio/mpeg', 'audio/ogg', 'audio/wav', 'audio/x-m4a'
])
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "trip_chat_objects_member_read" on storage.objects;
create policy "trip_chat_objects_member_read" on storage.objects for select to authenticated
  using (
    bucket_id = 'trip-chat'
    and name ~ '^[0-9a-fA-F-]{36}/[0-9a-fA-F-]{36}/[^/]+$'
    and public.is_trip_member((storage.foldername(name))[1]::uuid)
  );
drop policy if exists "trip_chat_objects_member_upload" on storage.objects;
create policy "trip_chat_objects_member_upload" on storage.objects for insert to authenticated
  with check (
    bucket_id = 'trip-chat'
    and name ~ '^[0-9a-fA-F-]{36}/[0-9a-fA-F-]{36}/[^/]+$'
    and (storage.foldername(name))[2] = (select auth.uid())::text
    and public.is_trip_member((storage.foldername(name))[1]::uuid)
  );
drop policy if exists "trip_chat_objects_owner_delete" on storage.objects;
create policy "trip_chat_objects_owner_delete" on storage.objects for delete to authenticated
  using (
    bucket_id = 'trip-chat'
    and name ~ '^[0-9a-fA-F-]{36}/[0-9a-fA-F-]{36}/[^/]+$'
    and (storage.foldername(name))[2] = (select auth.uid())::text
    and public.is_trip_member((storage.foldername(name))[1]::uuid)
  );

-- 反應即時更新
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
       where pubname = 'supabase_realtime' and schemaname = 'public'
         and tablename = 'message_reactions'
     ) then
    alter publication supabase_realtime add table public.message_reactions;
  end if;
end $$;

commit;

-- ============================================================
-- 第六段：頭像上傳＋旅行背景圖上傳
-- ============================================================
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

-- ============================================================
-- 第七段：旅行設置（改名稱／目的地／日期／背景）＋刪除旅行
-- 管理者可改／刪自己的旅行；刪旅行時關聯資料 cascade，
-- 管理者也能清掉相簿／聊天裡別人上傳的檔案。
-- ============================================================

begin;

grant select, insert, update, delete
  on table public.trips to authenticated;

drop policy if exists "trips_update_owner" on public.trips;
create policy "trips_update_owner" on public.trips for update to authenticated
  using (public.is_trip_owner(id)) with check (public.is_trip_owner(id));

drop policy if exists "trips_delete_owner" on public.trips;
create policy "trips_delete_owner" on public.trips for delete to authenticated
  using (public.is_trip_owner(id));

-- 相簿：管理者可刪自己旅行資料夾下的所有照片檔（路徑 <trip UUID>/<user UUID>/<檔名>）
drop policy if exists "trip_photo_objects_trip_owner_delete" on storage.objects;
create policy "trip_photo_objects_trip_owner_delete" on storage.objects for delete to authenticated
  using (
    bucket_id = 'trip-photos'
    and name ~ '^[0-9a-fA-F-]{36}/[0-9a-fA-F-]{36}/[^/]+$'
    and public.is_trip_owner((storage.foldername(name))[1]::uuid)
  );

-- 聊天附件：管理者可刪自己旅行資料夾下的所有相片／語音檔
drop policy if exists "trip_chat_objects_trip_owner_delete" on storage.objects;
create policy "trip_chat_objects_trip_owner_delete" on storage.objects for delete to authenticated
  using (
    bucket_id = 'trip-chat'
    and name ~ '^[0-9a-fA-F-]{36}/[0-9a-fA-F-]{36}/[^/]+$'
    and public.is_trip_owner((storage.foldername(name))[1]::uuid)
  );

commit;


-- ------------------------------------------------------------
-- 第八段：必備五項權限（改暱稱／退出旅行／移除成員／記帳編輯刪除／刪自己社群貼文）
-- （原檔 202612170008_essentials.sql）
-- ------------------------------------------------------------

-- 好碰遊：必備五項的權限重申（改暱稱／退出旅行／移除成員／記帳編輯刪除／刪自己社群貼文）
-- 大部分政策與 grant 原本就存在，這份是確保開通＋收緊成員刪除：
-- 管理者只能移除非管理者成員，一般成員只能退出自己，管理者不能把自己移除
-- （要結束旅行請用刪除旅行，避免旅行失去管理者）。
-- 可重複執行，不修改既有資料。

begin;

-- 改暱稱：本人可更新自己的 display_name（與頭像同一組 grant／政策重申）
grant select (id, display_name, avatar_url), update (display_name, avatar_url)
  on table public.profiles to authenticated;
drop policy if exists "profiles_update_self" on public.profiles;
create policy "profiles_update_self" on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- 退出旅行／移除成員
grant select, insert, update, delete
  on table public.trip_members to authenticated;
drop policy if exists "trip_members_delete_owner_or_self" on public.trip_members;
create policy "trip_members_delete_owner_or_self" on public.trip_members for delete to authenticated
  using (
    role <> 'owner'
    and (public.is_trip_owner(trip_id) or user_id = (select auth.uid()))
  );

-- 記帳編輯／刪除：旅行成員可共同編輯（沿用既有規則），分攤同步換批
grant select, insert, update, delete
  on table public.expenses to authenticated;
grant select, insert, update, delete
  on table public.expense_shares to authenticated;
drop policy if exists "expenses_members_update" on public.expenses;
create policy "expenses_members_update" on public.expenses for update to authenticated
  using (public.is_trip_member(trip_id))
  with check (
    public.is_trip_member(trip_id)
    and public.is_trip_member_user(trip_id, payer_id)
  );
drop policy if exists "expenses_members_delete" on public.expenses;
create policy "expenses_members_delete" on public.expenses for delete to authenticated
  using (public.is_trip_member(trip_id));
drop policy if exists "expense_shares_members_all" on public.expense_shares;
create policy "expense_shares_members_all" on public.expense_shares for all to authenticated
  using (exists (select 1 from public.expenses e where e.id = expense_id and public.is_trip_member(e.trip_id)))
  with check (exists (
    select 1 from public.expenses e
    where e.id = expense_id
      and public.is_trip_member(e.trip_id)
      and public.is_trip_member_user(e.trip_id, user_id)
  ));

-- 刪自己社群貼文：只有作者本人可刪
grant insert, update, delete on table public.public_posts to authenticated;
drop policy if exists "public_posts_delete_author" on public.public_posts;
create policy "public_posts_delete_author" on public.public_posts for delete to authenticated
  using (author_id = (select auth.uid()));

commit;

-- ------------------------------------------------------------
-- 第九段：聊天室多圖傳送（attachment_paths 整組路徑）
-- （原檔 202612170009_chat_multi_images.sql）
-- ------------------------------------------------------------

begin;

alter table public.messages
  add column if not exists attachment_paths text[] not null default '{}';

alter table public.messages drop constraint if exists messages_attachment_paths_check;
alter table public.messages add constraint messages_attachment_paths_check
  check (coalesce(array_length(attachment_paths, 1), 0) <= 6);

update public.messages
set attachment_paths = array[attachment_path]
where attachment_path is not null
  and coalesce(array_length(attachment_paths, 1), 0) = 0;

commit;

-- ------------------------------------------------------------
-- 第十段：上傳圖片大小放寬到 15MB（前端自動壓縮）
-- （原檔 202612180001_upload_size.sql）
-- ------------------------------------------------------------

begin;

update storage.buckets set file_size_limit = 15728640
where id in ('trip-photos', 'trip-chat', 'avatars', 'trip-covers');

commit;

-- ------------------------------------------------------------
-- 第十一段：社群五項＋旅行狀態＋自我介紹
-- （原檔 202612180002_community_status.sql）
-- ------------------------------------------------------------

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

-- ============================================================
-- 第十二段：聊天已讀狀態＋未讀紅點（202612180003）
-- ============================================================
-- 聊天已讀狀態＋未讀紅點（可重複執行）
begin;

-- 每位成員在每趟旅行記一個「讀到哪裡」時間點。
-- 第一次新增欄位時，舊成員以執行當下為起點，避免一上線就被舊訊息紅點淹沒；
-- 之後新訊息才會累積未讀，進聊天室標記已讀後紅點消失。
do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'trip_members' and column_name = 'last_read_at'
  ) then
    alter table public.trip_members add column last_read_at timestamptz;
    update public.trip_members set last_read_at = now() where last_read_at is null;
  end if;
end $$;
alter table public.trip_members
  add column if not exists last_read_message_id uuid references public.messages(id) on delete set null;

create index if not exists messages_trip_created_idx
  on public.messages(trip_id, created_at desc);

-- 成員本來就能讀同趟成員名單（含 last_read_at）；寫入只走下方 RPC，
-- 不開放直接 update，避免成員藉機改自己的 role。
grant select (last_read_at, last_read_message_id) on table public.trip_members to authenticated;

create or replace function public.mark_trip_chat_read(p_trip_id uuid, p_message_id uuid)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_read_at timestamptz;
  v_result timestamptz;
begin
  if (select auth.uid()) is null then
    raise exception 'not authenticated';
  end if;

  select m.created_at into v_read_at
  from public.messages m
  where m.id = p_message_id and m.trip_id = p_trip_id;
  if v_read_at is null then
    raise exception 'message not found';
  end if;

  update public.trip_members tm
  set last_read_at = greatest(coalesce(tm.last_read_at, '-infinity'::timestamptz), v_read_at),
      last_read_message_id = case
        when coalesce(tm.last_read_at, '-infinity'::timestamptz) <= v_read_at then p_message_id
        else tm.last_read_message_id
      end
  where tm.trip_id = p_trip_id and tm.user_id = (select auth.uid())
  returning tm.last_read_at into v_result;

  if v_result is null then
    raise exception 'not a trip member';
  end if;
  return v_result;
end;
$$;
revoke execute on function public.mark_trip_chat_read(uuid, uuid) from public, anon;
grant execute on function public.mark_trip_chat_read(uuid, uuid) to authenticated;

-- 已讀狀態即時更新：把 trip_members 加入 Realtime publication（前端另有輪詢降級）。
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
       where pubname = 'supabase_realtime' and schemaname = 'public'
         and tablename = 'trip_members'
     ) then
    alter publication supabase_realtime add table public.trip_members;
  end if;
end $$;

-- ============================================================
-- 第十三段：2026-12-19 大更新（202612190001_big_update）
-- 社群屏蔽/檢舉/追蹤、共享模板、打包清單、預算、日記照片、取消邀請
-- ============================================================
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

-- ============================================================
-- 第十四段：收藏景點庫（202612190002_favorite_spots）
-- 社群星星收藏 post_favorites 重申建表/權限/RLS，可重複執行。
-- ============================================================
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

-- ============================================================
-- 第十五段：社群分類可複選（202612190003_post_categories）
-- categories 陣列為主，舊 category 同步第一個，可重複執行。
-- ============================================================
-- 社群貼文分類可複選（2026-12-19）
-- categories 陣列為主（景點/美食/咖啡與甜點/住宿/交通/其他，可多選）；
-- 舊 category 單值保留相容，由 trigger 同步為 categories 的第一個。
-- 可重複執行。
begin;

alter table public.public_posts
  add column if not exists categories text[] not null default '{}';

-- 舊資料回填：categories 空時用舊 category
update public.public_posts
set categories = array[coalesce(nullif(category, ''), '景點')]
where coalesce(array_length(categories, 1), 0) = 0;

alter table public.public_posts drop constraint if exists public_posts_categories_check;
alter table public.public_posts add constraint public_posts_categories_check
  check (
    coalesce(array_length(categories, 1), 0) between 1 and 6
    and categories <@ array['景點','美食','咖啡與甜點','住宿','交通','其他']::text[]
  );

create or replace function public.sync_post_category()
returns trigger
language plpgsql
as $$
begin
  if coalesce(array_length(new.categories, 1), 0) = 0 then
    new.categories := array[coalesce(nullif(new.category, ''), '景點')];
  end if;
  new.category := new.categories[1];
  return new;
end;
$$;

drop trigger if exists public_posts_sync_category on public.public_posts;
create trigger public_posts_sync_category
  before insert or update on public.public_posts
  for each row execute function public.sync_post_category();

grant select (categories) on table public.public_posts to anon, authenticated;
grant insert, update, delete on table public.public_posts to authenticated;

commit;

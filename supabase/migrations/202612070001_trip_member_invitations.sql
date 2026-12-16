-- 好碰遊：以電子郵件帳號為對象的旅行邀請
-- 請在 Supabase SQL Editor 執行。保留既有 trip_invitations 與資料列。

begin;

alter table public.trip_invitations
  add column if not exists invitee_email text,
  add column if not exists invitee_user_id uuid references auth.users(id) on delete cascade;

-- 舊邀請碼資料保留，但舊的接受 RPC 會在下方停用。
alter table public.trip_invitations
  drop constraint if exists trip_invitations_status_check;
alter table public.trip_invitations
  add constraint trip_invitations_status_check
  check (status in ('pending', 'accepted', 'revoked', 'expired'));

create index if not exists trip_invitations_invitee_status_created_idx
  on public.trip_invitations (invitee_user_id, status, created_at desc);
create unique index if not exists trip_invitations_one_pending_per_trip_user_idx
  on public.trip_invitations (trip_id, invitee_user_id)
  where status = 'pending' and invitee_user_id is not null;

-- 保持 RLS 啟用。旅行管理者保留既有管理政策，受邀帳號只可讀自己的邀請。
alter table public.trip_invitations enable row level security;

drop policy if exists "trip_invitations_owner_all" on public.trip_invitations;
create policy "trip_invitations_owner_all"
  on public.trip_invitations for all to authenticated
  using (public.is_trip_owner(trip_id))
  with check (public.is_trip_owner(trip_id));

drop policy if exists "trip_invitations_invitee_select_own" on public.trip_invitations;
create policy "trip_invitations_invitee_select_own"
  on public.trip_invitations for select to authenticated
  using (invitee_user_id = (select auth.uid()));

-- 不讓瀏覽器直接讀 invite_code；前端只需要邀請狀態與對象欄位。
revoke select on table public.trip_invitations from public, anon, authenticated;
grant select (id, trip_id, invitee_email, invitee_user_id, created_by, status, expires_at, created_at, updated_at)
  on table public.trip_invitations to authenticated;
revoke insert, update, delete on table public.trip_invitations from public, anon, authenticated;

-- 舊的邀請碼接受流程關閉，避免未受邀帳號沿用舊 code 加入。
create or replace function public.accept_trip_invitation(code text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
begin
  raise exception '邀請碼加入已停用，請使用寄給你帳號的網站邀請通知';
end;
$$;
revoke execute on function public.accept_trip_invitation(text) from public, anon;
grant execute on function public.accept_trip_invitation(text) to authenticated;

-- 管理者依 email 建立帳號專屬邀請。只回傳該次邀請的必要資訊。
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

  -- 同一趟旅行的建立邀請流程序列化，避免並行請求建立重複邀請。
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

  if target_user_id is null then
    raise exception '這個電子郵件尚未註冊好碰遊，請對方先註冊後再邀請';
  end if;
  if target_user_id = (select auth.uid()) then
    raise exception '這是你自己的帳號，不需要邀請自己';
  end if;
  if exists (
    select 1 from public.trip_members tm
    where tm.trip_id = p_trip_id and tm.user_id = target_user_id
  ) then
    raise exception '這位旅伴已經加入這趟旅行';
  end if;

  update public.trip_invitations ti
  set status = 'expired'
  where ti.trip_id = p_trip_id
    and ti.invitee_user_id = target_user_id
    and ti.status = 'pending'
    and ti.expires_at is not null
    and ti.expires_at <= now();

  select ti.* into existing_invitation
  from public.trip_invitations ti
  where ti.trip_id = p_trip_id
    and ti.invitee_user_id = target_user_id
    and ti.status = 'pending'
    and (ti.expires_at is null or ti.expires_at > now())
  order by ti.created_at desc
  limit 1
  for update;

  select coalesce(nullif(btrim(p.display_name), ''), '旅伴') into target_name
  from public.profiles p where p.id = target_user_id;
  target_name := coalesce(target_name, '旅伴');

  if existing_invitation.id is not null then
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

-- 邀請者只能列出自己管理之旅行的有效待接受邀請。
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
    coalesce(nullif(btrim(p.display_name), ''), '旅伴'), ti.created_at, ti.expires_at
  from public.trip_invitations ti
  left join public.profiles p on p.id = ti.invitee_user_id
  where ti.trip_id = p_trip_id
    and ti.status = 'pending'
    and ti.invitee_user_id is not null
    and (ti.expires_at is null or ti.expires_at > now())
  order by ti.created_at desc;
end;
$$;

-- 登入者只會收到寄給自己帳號的有效邀請與有限旅行資訊。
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
begin
  if (select auth.uid()) is null then
    raise exception '請先登入查看旅行邀請';
  end if;

  return query
  select ti.id, ti.trip_id, t.name, t.destination,
    coalesce(nullif(btrim(owner_profile.display_name), ''), '旅行管理者'),
    ti.created_at, ti.expires_at
  from public.trip_invitations ti
  join public.trips t on t.id = ti.trip_id
  left join public.profiles owner_profile on owner_profile.id = ti.created_by
  where ti.invitee_user_id = (select auth.uid())
    and ti.status = 'pending'
    and (ti.expires_at is null or ti.expires_at > now())
  order by ti.created_at desc;
end;
$$;

-- 接受者只能接受明確指定自己的邀請；資料庫端同一交易寫入成員並更新狀態。
create or replace function public.accept_trip_invitation_by_id(p_invitation_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  invitation public.trip_invitations%rowtype;
begin
  if (select auth.uid()) is null then
    raise exception '請先登入再接受旅行邀請';
  end if;

  select ti.* into invitation
  from public.trip_invitations ti
  where ti.id = p_invitation_id
    and ti.invitee_user_id = (select auth.uid())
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
  set status = 'accepted'
  where id = invitation.id;

  return invitation.trip_id;
end;
$$;

revoke execute on function public.create_trip_invitation(uuid, text) from public, anon;
revoke execute on function public.list_trip_invitations_for_owner(uuid) from public, anon;
revoke execute on function public.list_my_trip_invitations() from public, anon;
revoke execute on function public.accept_trip_invitation_by_id(uuid) from public, anon;
grant execute on function public.create_trip_invitation(uuid, text) to authenticated;
grant execute on function public.list_trip_invitations_for_owner(uuid) to authenticated;
grant execute on function public.list_my_trip_invitations() to authenticated;
grant execute on function public.accept_trip_invitation_by_id(uuid) to authenticated;

commit;

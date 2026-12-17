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

commit;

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

commit;

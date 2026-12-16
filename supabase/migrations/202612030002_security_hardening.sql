-- 好碰遊安全補強
-- 舊的初始 Migration 已執行；請將本檔作為新的 SQL 在 Supabase SQL Editor 執行。

begin;

-- 避免一般公開角色透過 RPC 呼叫 SECURITY DEFINER 函式。
-- RLS policies 和接受邀請流程需要登入者執行，因此僅授權 authenticated。
revoke execute on function public.is_trip_member(uuid) from public, anon;
revoke execute on function public.is_trip_owner(uuid) from public, anon;
revoke execute on function public.is_trip_member_user(uuid, uuid) from public, anon;
revoke execute on function public.can_view_profile(uuid) from public, anon;
revoke execute on function public.accept_trip_invitation(text) from public, anon;

grant execute on function public.is_trip_member(uuid) to authenticated;
grant execute on function public.is_trip_owner(uuid) to authenticated;
grant execute on function public.is_trip_member_user(uuid, uuid) to authenticated;
grant execute on function public.can_view_profile(uuid) to authenticated;
grant execute on function public.accept_trip_invitation(text) to authenticated;

-- 即使登入者直接呼叫此函式，也只能檢查自己已加入的旅行成員。
create or replace function public.is_trip_member_user(target_trip_id uuid, target_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_trip_member(target_trip_id)
    and exists (
      select 1
      from public.trip_members tm
      where tm.trip_id = target_trip_id
        and tm.user_id = target_user_id
    );
$$;

-- 公開貼文仍可公開瀏覽，但讀者不能讀取作者的內部 UUID。
-- 前端讀取貼文時請明確指定下方欄位，不要使用 select('*')。
revoke select on table public.public_posts from public, anon, authenticated;
grant select (id, place_name, description, address, image_url, created_at, updated_at)
  on table public.public_posts to anon, authenticated;

commit;

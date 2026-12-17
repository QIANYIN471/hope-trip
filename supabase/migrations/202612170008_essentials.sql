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

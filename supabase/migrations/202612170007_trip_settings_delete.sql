-- 好碰遊：旅行設置（改名稱／目的地／日期／背景）＋刪除旅行
-- trips 的 update/delete 政策與 grants 原本就存在（只有管理者），這裡重申一次確保開通；
-- 刪 trips 時，trip_members／trip_invitations／itinerary_items／expenses（連 expense_shares）／
-- photos／diary_entries／messages（連 message_reactions）都由外鍵 on delete cascade 一起刪。
-- 另外補：旅行管理者刪除整趟旅行前，要能清掉相簿與聊天裡「別人上傳」的檔案
-- （原本 storage 刪除政策只准刪自己上傳的）。
-- 可重複執行。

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

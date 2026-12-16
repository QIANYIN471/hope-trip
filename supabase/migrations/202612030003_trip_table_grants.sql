-- 好碰遊旅行建立功能所需的資料表權限
-- 只補 SQL table grants；原有 RLS policies 繼續限制可讀取／新增的資料。

begin;

grant usage on schema public to authenticated;

-- 讀取自己的旅行、建立旅行並取得新增後的欄位資料。
grant select, insert on table public.trips to authenticated;

-- 讀取成員數量，以及套用 trip_members 上既有的 RLS 成員限制。
grant select on table public.trip_members to authenticated;

commit;

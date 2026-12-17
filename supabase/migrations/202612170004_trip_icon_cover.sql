-- 好碰遊：旅行標誌（emoji）與封面背景
-- trips 已有 cover_url（照片網址），本次新增 icon 與 cover_style（預設封面代碼）。
-- 可重複執行。

begin;

alter table public.trips
  add column if not exists icon text not null default '🧳'
    check (char_length(icon) between 1 and 16),
  add column if not exists cover_style text not null default 'gradient:mint'
    check (cover_style ~ '^(gradient|photo):[a-z-]+$');

comment on column public.trips.icon is '旅行標誌 emoji（建立旅行時選）';
comment on column public.trips.cover_style is '封面背景代碼：gradient:* 漸層或 photo:* 範例圖';

commit;

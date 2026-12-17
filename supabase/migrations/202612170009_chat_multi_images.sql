-- 好碰遊：聊天室多圖傳送（Messenger 風，一組圖片＋一段附帶訊息）
-- 一列 messages 存整組：attachment_paths 存全部路徑（最多 6 張），
-- attachment_path 保留第一張相容舊版顯示；content 存附帶訊息。
-- 反應／回覆／刪除都作用在整組（同一列）。可重複執行。

begin;

alter table public.messages
  add column if not exists attachment_paths text[] not null default '{}';

alter table public.messages drop constraint if exists messages_attachment_paths_check;
alter table public.messages add constraint messages_attachment_paths_check
  check (coalesce(array_length(attachment_paths, 1), 0) <= 6);

-- 舊單張訊息回填，讓整組路徑一致
update public.messages
set attachment_paths = array[attachment_path]
where attachment_path is not null
  and coalesce(array_length(attachment_paths, 1), 0) = 0;

commit;

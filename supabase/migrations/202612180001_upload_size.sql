-- 上傳圖片大小放寬：原始檔上限 15MB（前端上傳前自動壓縮到約 1MB，GIF 保留動畫）
-- 各 bucket 上限同步調高到 15MB（15728640 bytes），可重複執行。
begin;

update storage.buckets set file_size_limit = 15728640
where id in ('trip-photos', 'trip-chat', 'avatars', 'trip-covers');

commit;

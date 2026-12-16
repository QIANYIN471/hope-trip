-- 好碰遊 階段2：聊天／相簿／社群雲端化補強
-- 在 Supabase SQL Editor 執行（或 supabase db push）。可重複執行。
-- 前置：已執行先前全部 migration，特別是 202612160001_stage0_security_hardening.sql。
--
-- 背景：
-- - messages / photos 已在初始 migration 加入 supabase_realtime publication，
--   trip-photos 私有 bucket 與 storage policies 也已建立，本檔只做補強確認。
-- - bucket 原本不允許 GIF，前端相簿支援 JPG/PNG/WebP/GIF，這裡補上。
-- - public_posts 的 author_id 原本不在 select grant 內，登入者看不到作者是誰，
--   這裡只開放給 authenticated（anon 仍看不到 author_id）。

begin;

-- 1. 相簿 bucket：補 GIF、確認私有與大小上限（前端另限每張 2MB）
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('trip-photos', 'trip-photos', false, 2097152,
        array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/heic'])
on conflict (id) do update
  set public = false,
      file_size_limit = 2097152,
      allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/heic'];

-- 2. 社群貼文作者：只給登入者讀 author_id（用來顯示作者暱稱）
grant select (author_id) on table public.public_posts to authenticated;

-- 3. Realtime：確認聊天、相簿、社群貼文都在 publication 內（即時更新）
do $$
declare table_name text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach table_name in array array['messages', 'photos', 'public_posts'] loop
      if not exists (
        select 1 from pg_publication_tables
        where pubname = 'supabase_realtime'
          and schemaname = 'public'
          and tablename = table_name
      ) then
        execute format('alter publication supabase_realtime add table public.%I', table_name);
      end if;
    end loop;
  end if;
end;
$$;

commit;

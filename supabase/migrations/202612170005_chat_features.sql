-- 好碰遊：聊天室進階功能（相片／語音／位置／反應／回覆／編輯）
-- 可重複執行。檔案存私有 bucket trip-chat，路徑 <trip UUID>/<user UUID>/<filename>。

begin;

alter table public.messages
  add column if not exists type text not null default 'text'
    check (type in ('text', 'image', 'audio', 'location')),
  add column if not exists attachment_path text,
  add column if not exists latitude double precision
    check (latitude is null or latitude between -90 and 90),
  add column if not exists longitude double precision
    check (longitude is null or longitude between -180 and 180),
  add column if not exists audio_seconds integer
    check (audio_seconds is null or audio_seconds between 1 and 600),
  add column if not exists reply_to uuid references public.messages(id) on delete set null,
  add column if not exists edited_at timestamptz;

-- 相片／語音／位置訊息可以沒有文字內容
alter table public.messages alter column content set default '';
alter table public.messages drop constraint if exists messages_content_check;
alter table public.messages add constraint messages_content_check
  check (char_length(content) <= 4000);

-- 編輯自己的訊息（刪除政策初始 migration 已有）
drop policy if exists "messages_sender_update" on public.messages;
create policy "messages_sender_update" on public.messages for update to authenticated
  using (sender_id = (select auth.uid()) and public.is_trip_member(trip_id))
  with check (sender_id = (select auth.uid()) and public.is_trip_member(trip_id));

-- 訊息反應
create table if not exists public.message_reactions (
  message_id uuid not null references public.messages(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  emoji text not null check (char_length(emoji) between 1 and 16),
  created_at timestamptz not null default now(),
  primary key (message_id, user_id, emoji)
);
alter table public.message_reactions enable row level security;
revoke all on table public.message_reactions from public, anon;
grant select, insert, delete on table public.message_reactions to authenticated;

drop policy if exists "message_reactions_member_select" on public.message_reactions;
create policy "message_reactions_member_select" on public.message_reactions for select to authenticated
  using (exists (
    select 1 from public.messages m
    where m.id = message_id and public.is_trip_member(m.trip_id)
  ));
drop policy if exists "message_reactions_insert_self" on public.message_reactions;
create policy "message_reactions_insert_self" on public.message_reactions for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.messages m
      where m.id = message_id and public.is_trip_member(m.trip_id)
    )
  );
drop policy if exists "message_reactions_delete_self" on public.message_reactions;
create policy "message_reactions_delete_self" on public.message_reactions for delete to authenticated
  using (user_id = (select auth.uid()));

-- 聊天附件私有 bucket（相片 2MB 由前端限制；bucket 上限 5MB 容納語音）
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('trip-chat', 'trip-chat', false, 5242880, array[
  'image/jpeg', 'image/png', 'image/webp', 'image/gif',
  'audio/webm', 'audio/mp4', 'audio/mpeg', 'audio/ogg', 'audio/wav', 'audio/x-m4a'
])
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "trip_chat_objects_member_read" on storage.objects;
create policy "trip_chat_objects_member_read" on storage.objects for select to authenticated
  using (
    bucket_id = 'trip-chat'
    and name ~ '^[0-9a-fA-F-]{36}/[0-9a-fA-F-]{36}/[^/]+$'
    and public.is_trip_member((storage.foldername(name))[1]::uuid)
  );
drop policy if exists "trip_chat_objects_member_upload" on storage.objects;
create policy "trip_chat_objects_member_upload" on storage.objects for insert to authenticated
  with check (
    bucket_id = 'trip-chat'
    and name ~ '^[0-9a-fA-F-]{36}/[0-9a-fA-F-]{36}/[^/]+$'
    and (storage.foldername(name))[2] = (select auth.uid())::text
    and public.is_trip_member((storage.foldername(name))[1]::uuid)
  );
drop policy if exists "trip_chat_objects_owner_delete" on storage.objects;
create policy "trip_chat_objects_owner_delete" on storage.objects for delete to authenticated
  using (
    bucket_id = 'trip-chat'
    and name ~ '^[0-9a-fA-F-]{36}/[0-9a-fA-F-]{36}/[^/]+$'
    and (storage.foldername(name))[2] = (select auth.uid())::text
    and public.is_trip_member((storage.foldername(name))[1]::uuid)
  );

-- 反應即時更新
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
       where pubname = 'supabase_realtime' and schemaname = 'public'
         and tablename = 'message_reactions'
     ) then
    alter publication supabase_realtime add table public.message_reactions;
  end if;
end $$;

commit;

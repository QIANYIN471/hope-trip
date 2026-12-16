-- 旅行成員名單與登入暱稱需要的最小 profiles 讀取權限。
-- RLS 仍會透過 profiles_select_self_or_tripmates 限制可讀取的列。

begin;

grant select (id, display_name, avatar_url)
  on table public.profiles to authenticated;

commit;

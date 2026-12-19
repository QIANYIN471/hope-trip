-- 社群貼文分類可複選（2026-12-19）
-- categories 陣列為主（景點/美食/咖啡與甜點/住宿/交通/其他，可多選）；
-- 舊 category 單值保留相容，由 trigger 同步為 categories 的第一個。
-- 可重複執行。
begin;

alter table public.public_posts
  add column if not exists categories text[] not null default '{}';

-- 舊資料回填：categories 空時用舊 category
update public.public_posts
set categories = array[coalesce(nullif(category, ''), '景點')]
where coalesce(array_length(categories, 1), 0) = 0;

alter table public.public_posts drop constraint if exists public_posts_categories_check;
alter table public.public_posts add constraint public_posts_categories_check
  check (
    coalesce(array_length(categories, 1), 0) between 1 and 6
    and categories <@ array['景點','美食','咖啡與甜點','住宿','交通','其他']::text[]
  );

create or replace function public.sync_post_category()
returns trigger
language plpgsql
as $$
begin
  if coalesce(array_length(new.categories, 1), 0) = 0 then
    new.categories := array[coalesce(nullif(new.category, ''), '景點')];
  end if;
  new.category := new.categories[1];
  return new;
end;
$$;

drop trigger if exists public_posts_sync_category on public.public_posts;
create trigger public_posts_sync_category
  before insert or update on public.public_posts
  for each row execute function public.sync_post_category();

grant select (categories) on table public.public_posts to anon, authenticated;
grant insert, update, delete on table public.public_posts to authenticated;

commit;

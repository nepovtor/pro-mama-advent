-- PRO MAMA Advent: apply to a new Supabase project.
create table public.advent_editors(email text primary key check(email=lower(email)));
alter table public.advent_editors enable row level security;
grant select on public.advent_editors to authenticated;
create policy "Editors can see their own access" on public.advent_editors for select to authenticated using(email=lower((select auth.jwt())->>'email'));
create table public.advent_days(
 day smallint primary key check(day between 1 and 25),
 title text not null check(length(title) between 1 and 80),
 description text not null default '' check(length(description)<=600),
 button_label text not null default 'Открыть подарок' check(length(button_label)<=40),
 gift_url text check(length(gift_url)<=2000),
 image_url text check(length(image_url)<=2000),
 published boolean not null default false,
 updated_at timestamptz not null default now()
);
alter table public.advent_days enable row level security;
grant select on public.advent_days to anon,authenticated;
grant insert,update on public.advent_days to authenticated;
create policy "Visitors can see published gifts" on public.advent_days for select to anon using(published);
create policy "Signed in visitors and editors can see gifts" on public.advent_days for select to authenticated using(published or exists(select 1 from public.advent_editors where email=lower((select auth.jwt())->>'email')));
create policy "Editors can add gifts" on public.advent_days for insert to authenticated with check(exists(select 1 from public.advent_editors where email=lower((select auth.jwt())->>'email')));
create policy "Editors can update gifts" on public.advent_days for update to authenticated using(exists(select 1 from public.advent_editors where email=lower((select auth.jwt())->>'email'))) with check(exists(select 1 from public.advent_editors where email=lower((select auth.jwt())->>'email')));
insert into public.advent_days(day,title,button_label,gift_url,published) values(5,'Что делать после ПДР?','Открыть гайд','guide.html',true);
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values('advent-assets','advent-assets',true,10485760,array['image/jpeg','image/png','image/webp','image/gif','application/pdf','video/mp4']);
create policy "Everyone can read advent assets" on storage.objects for select to anon,authenticated using(bucket_id='advent-assets');
create policy "Editors can upload advent assets" on storage.objects for insert to authenticated with check(bucket_id='advent-assets' and exists(select 1 from public.advent_editors where email=lower((select auth.jwt())->>'email')));
-- Later the authenticated read policy was simplified to avoid duplicate permissive policies.
drop policy "Signed in visitors and editors can see gifts" on public.advent_days;
create policy "Signed in visitors can see published gifts" on public.advent_days for select to authenticated using(published);

-- Published gifts remain private until midnight in Minsk on their calendar day.
alter policy "Visitors can see published gifts" on public.advent_days
  using (published and now() >= make_timestamptz(2026, 12, day, 0, 0, 0, 'Europe/Minsk'));
alter policy "Signed in visitors can see published gifts" on public.advent_days
  using (published and now() >= make_timestamptz(2026, 12, day, 0, 0, 0, 'Europe/Minsk'));

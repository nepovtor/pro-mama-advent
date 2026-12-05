-- Anonymous visit events. Only the server-side Edge Function can write/read them.
-- A visit is one successful visit event from a browser tab session.
create table public.advent_visits (
  id bigint generated always as identity primary key,
  visited_at timestamptz not null default now(),
  visit_date date not null default ((now() at time zone 'Europe/Minsk')::date)
);
create index advent_visits_visit_date_idx on public.advent_visits (visit_date);
alter table public.advent_visits enable row level security;
revoke all on public.advent_visits from anon, authenticated;

-- Analytics v2. Historical advent_visits rows keep visitor_hash NULL.
alter table public.advent_visits
  add column visitor_hash text
  check (visitor_hash is null or visitor_hash ~ '^[0-9a-f]{64}$');

create table public.advent_unique_visitors (
  visitor_hash text primary key check (visitor_hash ~ '^[0-9a-f]{64}$'),
  first_seen_at timestamptz not null,
  last_seen_at timestamptz not null,
  check (last_seen_at >= first_seen_at)
);
create index advent_unique_visitors_last_seen_idx
  on public.advent_unique_visitors (last_seen_at);

create table public.advent_daily_visitors (
  visit_date date not null,
  visitor_hash text not null references public.advent_unique_visitors(visitor_hash),
  first_seen_at timestamptz not null,
  primary key (visit_date, visitor_hash)
);
create index advent_daily_visitors_hash_idx
  on public.advent_daily_visitors (visitor_hash);

alter table public.advent_unique_visitors enable row level security;
alter table public.advent_daily_visitors enable row level security;
revoke all on public.advent_visits, public.advent_unique_visitors, public.advent_daily_visitors
  from anon, authenticated;

create schema advent_private;
create table advent_private.rate_counters (
  scope text not null check (scope in (
    'browser_minute', 'browser_day', 'ip_minute', 'ip_day',
    'new_ip_day', 'global_minute', 'global_day'
  )),
  subject_hash text not null,
  hits integer not null check (hits > 0),
  expires_at timestamptz not null,
  primary key (scope, subject_hash)
);
create index advent_rate_counters_expires_idx on advent_private.rate_counters (expires_at);
revoke all on schema advent_private from public, anon, authenticated;
revoke all on advent_private.rate_counters from public, anon, authenticated;

create function advent_private.take_quota(
  p_scope text, p_subject text, p_limit integer, p_period interval
) returns boolean language plpgsql security definer set search_path = ''
as $$
declare v_accepted boolean;
begin
  insert into advent_private.rate_counters as c (scope, subject_hash, hits, expires_at)
  values (p_scope, p_subject, 1, now() + p_period)
  on conflict (scope, subject_hash) do update
    set hits = case when c.expires_at <= now() then 1 else c.hits + 1 end,
        expires_at = case when c.expires_at <= now() then excluded.expires_at else c.expires_at end
    where c.expires_at <= now() or c.hits < p_limit
  returning true into v_accepted;
  return coalesce(v_accepted, false);
end;
$$;
revoke all on function advent_private.take_quota(text,text,integer,interval) from public;

create or replace function public.record_advent_visit(
  p_visitor_hash text, p_ip_hash text default null
) returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  v_now timestamptz := now();
  v_today date := (now() at time zone 'Europe/Minsk')::date;
  v_new boolean;
  v_today_new boolean;
  v_rows integer;
begin
  if p_visitor_hash is null or p_visitor_hash !~ '^[0-9a-f]{64}$'
    or (p_ip_hash is not null and p_ip_hash !~ '^[0-9a-f]{64}$') then
    raise exception 'Invalid anonymous visitor token' using errcode = '22023';
  end if;

  -- Serialize requests for the same browser before checking whether it is new.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_visitor_hash, 882071));
  select not exists (
    select 1 from public.advent_unique_visitors where visitor_hash = p_visitor_hash
  ) into v_new;

  if not advent_private.take_quota('browser_minute', p_visitor_hash, 10, interval '1 minute') then
    return pg_catalog.jsonb_build_object('accepted', false, 'reason', 'rate_limited');
  end if;
  if not advent_private.take_quota('browser_day', p_visitor_hash, 100, interval '1 day') then
    return pg_catalog.jsonb_build_object('accepted', false, 'reason', 'rate_limited');
  end if;
  if p_ip_hash is not null then
    if not advent_private.take_quota('ip_minute', p_ip_hash, 120, interval '1 minute') then
      return pg_catalog.jsonb_build_object('accepted', false, 'reason', 'rate_limited');
    end if;
    if not advent_private.take_quota('ip_day', p_ip_hash, 2000, interval '1 day') then
      return pg_catalog.jsonb_build_object('accepted', false, 'reason', 'rate_limited');
    end if;
    if v_new and not advent_private.take_quota('new_ip_day', p_ip_hash, 100, interval '1 day') then
      return pg_catalog.jsonb_build_object('accepted', false, 'reason', 'rate_limited');
    end if;
  end if;
  if not advent_private.take_quota('global_minute', 'all', 600, interval '1 minute') then
    return pg_catalog.jsonb_build_object('accepted', false, 'reason', 'rate_limited');
  end if;
  if not advent_private.take_quota('global_day', 'all', 50000, interval '1 day') then
    return pg_catalog.jsonb_build_object('accepted', false, 'reason', 'rate_limited');
  end if;

  insert into public.advent_unique_visitors (visitor_hash, first_seen_at, last_seen_at)
  values (p_visitor_hash, v_now, v_now)
  on conflict (visitor_hash) do update
    set last_seen_at = greatest(
      advent_unique_visitors.last_seen_at, excluded.last_seen_at
    );

  insert into public.advent_daily_visitors (visit_date, visitor_hash, first_seen_at)
  values (v_today, p_visitor_hash, v_now)
  on conflict (visit_date, visitor_hash) do nothing;
  get diagnostics v_rows = row_count;
  v_today_new := v_rows = 1;

  insert into public.advent_visits (visitor_hash, visited_at, visit_date)
  values (p_visitor_hash, v_now, v_today);
  -- Discard expired pseudonymous rate keys gradually, without a paid scheduler.
  if pg_catalog.random() < 0.02 then
    delete from advent_private.rate_counters
    where ctid in (
      select ctid from advent_private.rate_counters
      where expires_at < v_now order by expires_at limit 100
    );
  end if;
  return pg_catalog.jsonb_build_object(
    'accepted', true, 'new_browser', v_new, 'new_today', v_today_new
  );
end;
$$;
revoke all on function public.record_advent_visit(text,text) from public, anon, authenticated;
grant execute on function public.record_advent_visit(text,text) to service_role;

create function public.advent_analytics_summary()
returns jsonb language sql stable security definer set search_path = ''
as $$
  select pg_catalog.jsonb_build_object(
    'unique_total', (select count(*) from public.advent_unique_visitors),
    'unique_today', (
      select count(*) from public.advent_daily_visitors
      where visit_date = (now() at time zone 'Europe/Minsk')::date
    ),
    'unique_yesterday', (
      select count(*) from public.advent_daily_visitors
      where visit_date = (now() at time zone 'Europe/Minsk')::date - 1
    ),
    'unique_last7', (
      select count(*) from public.advent_unique_visitors
      where last_seen_at >= (
        (((now() at time zone 'Europe/Minsk')::date - 6)::timestamp)
        at time zone 'Europe/Minsk'
      )
    ),
    'total_visits', (select count(*) from public.advent_visits),
    'legacy_visits', (
      select count(*) from public.advent_visits where visitor_hash is null
    )
  );
$$;
revoke all on function public.advent_analytics_summary() from public, anon, authenticated;
grant execute on function public.advent_analytics_summary() to service_role;

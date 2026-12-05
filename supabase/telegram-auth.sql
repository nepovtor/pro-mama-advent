-- Add private OTP and session storage after schema.sql.
create table public.advent_login_codes(
 id bigint generated always as identity primary key,
 code_hash text not null,
 created_at timestamptz not null default now(),
 expires_at timestamptz not null,
 attempts smallint not null default 0,
 used_at timestamptz
);
alter table public.advent_login_codes enable row level security;
revoke all on public.advent_login_codes from anon,authenticated;
create table public.advent_admin_sessions(
 token_hash text primary key,
 created_at timestamptz not null default now(),
 expires_at timestamptz not null
);
alter table public.advent_admin_sessions enable row level security;
revoke all on public.advent_admin_sessions from anon,authenticated;

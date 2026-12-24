-- Daily or weekly (canvas 9D + 9F, 2026-12-24).
-- Readers can sign up for one email a week (Saturdays, the week's best 7),
-- switch from any email footer, and are offered weekly before unsubscribing.

alter table public.subscribers
  add column if not exists frequency text not null default 'daily'
  check (frequency in ('daily', 'weekly'));

-- Exactly one weekly send per Saturday (IST), like digest_log for the daily.
create table if not exists public.weekly_digest_log (
  send_date date primary key,
  sent_at timestamptz not null default now(),
  recipients integer not null default 0,
  story_count integer not null default 0
);
alter table public.weekly_digest_log enable row level security;

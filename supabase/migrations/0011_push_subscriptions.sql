-- 0011: browser notifications ("morning alert").
--
-- Why: 80% of readers are on laptops (Clarity, Nov-Dec 2026). A free web push
-- each morning brings them back without email or WhatsApp costs.
-- One row per browser that turned the alert on. No names or emails: a push
-- endpoint plus its two encryption keys, which the browser can revoke at any
-- time. host keeps preview test subscriptions out of the production send
-- (previews share the database).
--
-- Service-role only: RLS enabled with NO policies.
create table if not exists public.push_subscriptions (
  id            bigserial primary key,
  created_at    timestamptz not null default now(),
  endpoint      text not null unique,
  p256dh        text not null,
  auth          text not null,
  host          text,
  last_sent_on  date,
  fail_count    int not null default 0
);
create index if not exists push_subscriptions_host_idx on public.push_subscriptions (host);
alter table public.push_subscriptions enable row level security;

-- 0010: one-question reader poll on the homepage.
--
-- Why: the December survey suggested designers want "what changed in my
-- tools" each morning, but 19 answers is thin. A one-tap poll on the site
-- asks every reader the same question before we build a tools slot.
-- One vote per browser (enforced client-side with localStorage); no ids or
-- personal data stored. Previews share the DB, so host lets reports count
-- production only.
--
-- Service-role only: RLS enabled with NO policies.
create table if not exists public.poll_votes (
  id        bigserial primary key,
  voted_at  timestamptz not null default now(),
  poll      text not null,
  choice    text not null,
  host      text
);
create index if not exists poll_votes_poll_idx on public.poll_votes (poll);
alter table public.poll_votes enable row level security;

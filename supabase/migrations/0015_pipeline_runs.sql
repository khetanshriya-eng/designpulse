-- 0015: a record of every pipeline run (2026-12-24).
--
-- On 24 Dec the 6 am run sent the email, then stopped before fetch/curate,
-- and Vercel Hobby keeps logs for about an hour, so the cause was lost. Each
-- run now writes a row here and updates it as each step starts and ends, so
-- a run that dies shows its last step. Rows older than 60 days are pruned by
-- the pipeline itself. Service role only (RLS on, no policies).
create table if not exists public.pipeline_runs (
  id bigserial primary key,
  started_at timestamptz not null default now(),
  kind text not null,              -- 'morning' (with digest) or 'content'
  trigger text,                    -- 'vercel-cron', 'github-watchdog', 'manual'
  host text,
  status text not null default 'running', -- running | ok | failed (a row left 'running' = the run was killed)
  steps jsonb not null default '[]'::jsonb,
  finished_at timestamptz,
  duration_ms integer
);
create index if not exists pipeline_runs_started_idx on public.pipeline_runs (started_at desc);
alter table public.pipeline_runs enable row level security;

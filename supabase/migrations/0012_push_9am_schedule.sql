-- 0012: send the browser notification at 09:00 IST (03:30 UTC).
--
-- Why Supabase: Vercel Hobby allows two crons and the pipeline uses both;
-- GitHub's schedules have run 5-8 hours late. pg_cron + pg_net run on time
-- and cost nothing. The job calls /api/cron/push, which is safe to repeat
-- (each browser is stamped with the day it was sent).
--
-- The CRON_SECRET is kept in Supabase Vault, never in this file. Run once,
-- replacing PASTE_CRON_SECRET with the same value as the Vercel env var:
--   select vault.create_secret('PASTE_CRON_SECRET', 'cron_secret');
create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.unschedule('designator-push-9am')
where exists (select 1 from cron.job where jobname = 'designator-push-9am');

select cron.schedule(
  'designator-push-9am',
  '30 3 * * *',
  $$
  select net.http_get(
    url := 'https://www.designatorapp.com/api/cron/push',
    headers := jsonb_build_object(
      'Authorization',
      'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')
    ),
    timeout_milliseconds := 30000
  );
  $$
);

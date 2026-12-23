-- 0014: readers pick their alert time (2026-12-23).
--
-- send_hour is the local hour (0-23) the reader chose, tz their browser's
-- time zone. Existing alerts keep 9 am India time. last_sent_on now holds
-- the reader's local date of the last send.
alter table public.push_subscriptions
  add column if not exists send_hour smallint not null default 9 check (send_hour between 0 and 23),
  add column if not exists tz text not null default 'Asia/Kolkata';

-- Run the sender every 30 minutes (on :00 and :30 UTC) so whole-hour and
-- half-hour zones (India is UTC+5:30) both get their hour on time.
select cron.alter_job(
  (select jobid from cron.job where jobname = 'designator-push-9am'),
  schedule := '0,30 * * * *'
);

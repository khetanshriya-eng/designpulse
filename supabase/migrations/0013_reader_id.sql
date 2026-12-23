-- Returning readers (2026-12-23): an anonymous id kept in the reader's
-- browser (localStorage), so a second visit on another day counts as the
-- same reader. No name, email or IP is tied to it.
alter table public.reader_visits add column if not exists reader_id text;
create index if not exists reader_visits_reader_idx on public.reader_visits (reader_id);

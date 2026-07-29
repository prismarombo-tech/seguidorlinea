create table if not exists public.line_records (
  id bigint generated always as identity primary key,
  track integer not null,
  line_mode text not null default 'hybrid' check (line_mode in ('black','white','hybrid')),
  name text not null,
  course text not null,
  time_ms integer not null check (time_ms >= 1500),
  penalties integer not null default 0 check (penalties >= 0),
  params jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- Actualiza también proyectos creados con la versión anterior de 10 pistas.
alter table public.line_records
  drop constraint if exists line_records_track_check;

alter table public.line_records
  add constraint line_records_track_check check (track between 1 and 13);

create index if not exists line_records_ranking_idx
  on public.line_records (track, line_mode, time_ms, penalties, created_at);

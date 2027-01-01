-- Nyekora Village time anchor (P3-1)
-- Run in Supabase SQL Editor.
-- Stores a single global village-time anchor so time continues across refresh/re-entry
-- without any always-on server process. Clients compute elapsed time from the anchor.

create table if not exists public.nyekora_village_time (
  id text primary key,                       -- 'global'
  day_index integer not null default 0,
  minute_of_day integer not null default 360, -- 06:00
  paused boolean not null default true,
  minutes_per_tick integer not null default 10,
  tick_ms integer not null default 1000,
  season_length_days integer not null default 30,
  anchor_real_ms bigint,                      -- Date.now() when running started
  anchor_day_index integer,                   -- day_index at anchor
  anchor_minute_of_day integer,               -- minute_of_day at anchor
  updated_at timestamptz not null default now()
);

-- Public read (village viewers)
alter table public.nyekora_village_time enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'nyekora_village_time' and policyname = 'village_time_public_read'
  ) then
    create policy village_time_public_read
      on public.nyekora_village_time
      for select
      to anon, authenticated
      using (true);
  end if;
end $$;

-- Write policy:
-- Village page currently has no login UI, so this allows anon+authenticated writes
-- for the single global row. Tighten to owner-only if you add village auth later.
do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'nyekora_village_time' and policyname = 'village_time_write_global'
  ) then
    create policy village_time_write_global
      on public.nyekora_village_time
      for all
      to anon, authenticated
      using (id = 'global')
      with check (id = 'global');
  end if;
end $$;

-- Seed row (idempotent)
insert into public.nyekora_village_time (id, day_index, minute_of_day, paused, minutes_per_tick, tick_ms, season_length_days, updated_at)
values ('global', 0, 360, true, 10, 1000, 30, now())
on conflict (id) do nothing;

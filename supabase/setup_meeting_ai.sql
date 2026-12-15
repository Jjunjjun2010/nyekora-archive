-- Nyekora Archive: AI NPC 회의 기록 표
-- 사용법: Supabase 대시보드 → SQL Editor → New query → 이 파일 내용을 붙여 넣고 Run.
--         또는 `supabase db query --remote=<ref> --file supabase/setup_meeting_ai.sql`
-- 여러 번 실행해도 안전합니다.
--
-- 이 표는 회의 기록 보존용입니다.
--   - 회의 결과는 항상 Proposal(official:false)이며 Canon이 아닙니다.
--   - 기록관 공식 데이터(public.nyekora_archive)와는 완전히 분리되어 있습니다.
--   - 사용자별 RLS로 본인 행만 읽고 쓸 수 있습니다.

create table if not exists public.meeting_ai_records (
  owner_id   uuid        not null references auth.users (id) on delete cascade,
  meeting_id text        not null,
  data       jsonb       not null default '{}'::jsonb,
  status     text        not null default 'draft',
  version    integer     not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (owner_id, meeting_id)
);

create index if not exists meeting_ai_records_owner_updated_idx
  on public.meeting_ai_records (owner_id, updated_at desc);

alter table public.meeting_ai_records enable row level security;

drop policy if exists "meeting_ai_records_select_own" on public.meeting_ai_records;
create policy "meeting_ai_records_select_own" on public.meeting_ai_records
  for select to authenticated
  using ((select auth.uid()) = owner_id);

drop policy if exists "meeting_ai_records_insert_own" on public.meeting_ai_records;
create policy "meeting_ai_records_insert_own" on public.meeting_ai_records
  for insert to authenticated
  with check ((select auth.uid()) = owner_id);

drop policy if exists "meeting_ai_records_update_own" on public.meeting_ai_records;
create policy "meeting_ai_records_update_own" on public.meeting_ai_records
  for update to authenticated
  using ((select auth.uid()) = owner_id)
  with check ((select auth.uid()) = owner_id);

drop policy if exists "meeting_ai_records_delete_own" on public.meeting_ai_records;
create policy "meeting_ai_records_delete_own" on public.meeting_ai_records
  for delete to authenticated
  using ((select auth.uid()) = owner_id);

revoke all on public.meeting_ai_records from anon;
grant select, insert, update, delete on public.meeting_ai_records to authenticated;

-- ============================================================
-- nyekora-archive : 공개 읽기 + 소유자 전용 수정 + Realtime
-- Supabase SQL Editor 에서 1회 실행하세요. (Edge Function 배포 아님)
--
--  - 방문자(anon): village_chats / nyekora_archive 를 읽기만 가능
--  - 수정(insert/update/delete): barami77j@gmail.com 으로 로그인한 경우만
--  - nyekora_notify_* (알림 설정/스냅샷/로그)는 계속 본인 전용(비공개)
-- ============================================================

-- 1) 소유자 판별 -------------------------------------------------
create or replace function public.nyekora_is_owner()
returns boolean
language sql
stable
as $$
  select lower(coalesce(auth.jwt() ->> 'email', '')) = 'barami77j@gmail.com'
$$;
revoke all on function public.nyekora_is_owner() from public;
grant execute on function public.nyekora_is_owner() to anon, authenticated;

-- 클라이언트가 공개 데이터의 소유자 행을 찾을 때 사용 (민감정보 아님)
create or replace function public.nyekora_owner_uid()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select u.id
  from auth.users u
  where lower(u.email) = 'barami77j@gmail.com'
  limit 1
$$;
revoke all on function public.nyekora_owner_uid() from public;
grant execute on function public.nyekora_owner_uid() to anon, authenticated;

-- 2) village_chats ----------------------------------------------
alter table public.village_chats enable row level security;

-- 읽기: 누구나
drop policy if exists "village_chats_select_public" on public.village_chats;
create policy "village_chats_select_public" on public.village_chats
  for select to anon, authenticated
  using (true);

-- 쓰기: 소유자만 (기존 own 쓰기 정책은 제거)
drop policy if exists "village_chats_insert_own" on public.village_chats;
drop policy if exists "village_chats_update_own" on public.village_chats;

drop policy if exists "village_chats_insert_owner" on public.village_chats;
create policy "village_chats_insert_owner" on public.village_chats
  for insert to authenticated
  with check (public.nyekora_is_owner() and owner_id = (select auth.uid()));

drop policy if exists "village_chats_update_owner" on public.village_chats;
create policy "village_chats_update_owner" on public.village_chats
  for update to authenticated
  using (public.nyekora_is_owner() and owner_id = (select auth.uid()))
  with check (public.nyekora_is_owner() and owner_id = (select auth.uid()));

drop policy if exists "village_chats_delete_owner" on public.village_chats;
create policy "village_chats_delete_owner" on public.village_chats
  for delete to authenticated
  using (public.nyekora_is_owner() and owner_id = (select auth.uid()));

grant select on public.village_chats to anon;
grant select, insert, update, delete on public.village_chats to authenticated;

-- 3) nyekora_archive -------------------------------------------
alter table public.nyekora_archive enable row level security;

drop policy if exists "nyekora_archive_select_public" on public.nyekora_archive;
create policy "nyekora_archive_select_public" on public.nyekora_archive
  for select to anon, authenticated
  using (true);

drop policy if exists "nyekora_archive_insert_own" on public.nyekora_archive;
drop policy if exists "nyekora_archive_update_own" on public.nyekora_archive;

drop policy if exists "nyekora_archive_insert_owner" on public.nyekora_archive;
create policy "nyekora_archive_insert_owner" on public.nyekora_archive
  for insert to authenticated
  with check (public.nyekora_is_owner() and owner_id = (select auth.uid()));

drop policy if exists "nyekora_archive_update_owner" on public.nyekora_archive;
create policy "nyekora_archive_update_owner" on public.nyekora_archive
  for update to authenticated
  using (public.nyekora_is_owner() and owner_id = (select auth.uid()))
  with check (public.nyekora_is_owner() and owner_id = (select auth.uid()));

grant select on public.nyekora_archive to anon;
grant select, insert, update on public.nyekora_archive to authenticated;

-- 4) Realtime --------------------------------------------------
alter table public.village_chats replica identity full;
alter table public.nyekora_archive replica identity full;

do $$
begin
  begin
    alter publication supabase_realtime add table public.village_chats;
  exception when duplicate_object then null;
  end;
  begin
    alter publication supabase_realtime add table public.nyekora_archive;
  exception when duplicate_object then null;
  end;
end $$;

-- Make-up classes: one row per missed class that management has decided on (owed, booked, used or refused).
-- Additive only: no existing table, function or policy is changed. Safe to run more than once.
create table if not exists public.acad_makeups (
  id           text primary key,                       -- <swimmer id>__<missed date>, so a missed day can only be added once
  swimmer_id   text not null references public.acad_swimmers(id) on delete cascade,
  program      text not null default 'kids',
  swimmer_name text not null,                          -- kept here because the make-up coach may not be allowed to read the swimmer's own row
  level        integer not null,
  missed_on    date not null,
  reason       text,
  status       text not null default 'owed' check (status in ('owed','booked','done','missed','declined')),
  sessions     jsonb not null default '[]'::jsonb,     -- the booked class: [{date, week, day, time, coach, lane}], same shape as camp bookings
  created_at   timestamptz not null default now(),
  created_by   uuid default auth.uid(),
  updated_at   timestamptz not null default now(),
  updated_by   uuid default auth.uid()
);
create index if not exists acad_makeups_swimmer_idx on public.acad_makeups (swimmer_id);

alter table public.acad_makeups enable row level security;
revoke all on public.acad_makeups from anon;
grant select, insert, update, delete on public.acad_makeups to authenticated;

drop policy if exists acad_makeups_mgmt on public.acad_makeups;
create policy acad_makeups_mgmt on public.acad_makeups for all to authenticated
  using ((select public.acad_is_mgmt())) with check ((select public.acad_is_mgmt()));

-- a coach sees only make-ups booked into their own class
drop policy if exists acad_makeups_coach_read on public.acad_makeups;
create policy acad_makeups_coach_read on public.acad_makeups for select to authenticated
  using (public.acad_session_coaches(sessions) && (select public.acad_my_coach_names()));

-- attendance for a booked make-up, for management or the coach of that class; nothing else on the row can be changed by a coach
create or replace function public.acad_makeup_mark(p_id text, p_status text)
returns void language plpgsql security definer set search_path to 'public' as $$
begin
  if p_status is null or p_status not in ('booked','done','missed') then raise exception 'Unknown status'; end if;
  update acad_makeups set status = p_status, updated_at = now(), updated_by = auth.uid()
   where id = p_id and status in ('booked','done','missed')
     and (acad_is_mgmt() or acad_session_coaches(sessions) && acad_my_coach_names());
  if not found then raise exception 'You do not have permission to change this make-up'; end if;
end $$;
revoke all on function public.acad_makeup_mark(text, text) from public, anon;
grant execute on function public.acad_makeup_mark(text, text) to authenticated;

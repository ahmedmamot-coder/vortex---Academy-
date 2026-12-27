-- Coaches read swimmers through views that leave out payment, fee and renewal details. Additive: run before the app update.
create or replace view public.acad_swimmers_for_coach with (security_barrier = true) as
  select id, coach_id, program, name, dob, age, level, sessions, group_note, pt_type, active, last, start_date, created_at, updated_at
  from public.acad_swimmers s
  where s.coach_id = any ((select public.acad_my_coach_ids())::text[])
     or public.acad_session_coaches(s.sessions) && (select public.acad_my_coach_names())
     or s.id = any ((select public.acad_my_camp_swimmers())::text[]);

create or replace view public.acad_camp_bookings_for_coach with (security_barrier = true) as
  select id, camp_id, swimmer_id, sessions, status, created_at, updated_at
  from public.acad_camp_bookings b
  where public.acad_session_coaches(b.sessions) && (select public.acad_my_coach_names());

create or replace view public.acad_term_schedules_coach with (security_barrier = true) as
  select term_start, swimmer_id, program, coach_id, name, dob, age, level, sessions, start_date
  from public.acad_term_schedules t
  where t.coach_id = any ((select public.acad_my_coach_ids())::text[])
     or public.acad_session_coaches(t.sessions) && (select public.acad_my_coach_names());

revoke all on public.acad_swimmers_for_coach, public.acad_camp_bookings_for_coach, public.acad_term_schedules_coach from public, anon, authenticated;
grant select on public.acad_swimmers_for_coach, public.acad_camp_bookings_for_coach, public.acad_term_schedules_coach to authenticated;

create or replace function public.acad_owns_swimmer(sid text) returns boolean
language sql stable security definer set search_path to 'public' as $$
  select exists (select 1 from acad_swimmers s where s.id = sid and acad_owns_coach(s.coach_id))
$$;

-- A coach adds or edits their own swimmers. Only the listed fields are taken; anything else is ignored.
create or replace function public.acad_coach_save_swimmer(p jsonb) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare sid text := p->>'id'; mine text[] := acad_my_coach_ids(); cur acad_swimmers; r acad_swimmers;
  ok constant text[] := array['coach_id','program','name','dob','age','level','sessions','group_note','pt_type','active','last','start_date'];
  safe jsonb; out jsonb;
begin
  if coalesce(sid, '') = '' or cardinality(mine) = 0 then raise exception 'permission denied'; end if;
  select coalesce(jsonb_object_agg(key, value), '{}') into safe from jsonb_each(p) where key = any(ok);
  select * into cur from acad_swimmers where id = sid for update;
  if found then
    if not coalesce(cur.coach_id = any(mine), false) or (safe ? 'coach_id' and not coalesce(safe->>'coach_id' = any(mine), false)) then raise exception 'permission denied'; end if;
    r := jsonb_populate_record(cur, safe);
    update acad_swimmers set coach_id = r.coach_id, program = r.program, name = r.name, dob = r.dob, age = r.age, level = r.level, sessions = r.sessions,
      group_note = r.group_note, pt_type = r.pt_type, active = r.active, last = r.last, start_date = r.start_date, updated_at = now() where id = sid;
  else
    if not coalesce(safe->>'coach_id' = any(mine), false) then raise exception 'permission denied'; end if;
    perform acad__upsert('acad_swimmers', 'id', safe || jsonb_build_object('id', sid, 'updated_at', now()));
  end if;
  select to_jsonb(v) into out from acad_swimmers_for_coach v where v.id = sid;
  return out;
end $$;
revoke all on function public.acad_coach_save_swimmer(jsonb), public.acad_owns_swimmer(text) from public, anon;
grant execute on function public.acad_coach_save_swimmer(jsonb), public.acad_owns_swimmer(text) to authenticated;

-- These rules looked swimmers up with the coach's own access; use the helper so they keep working after step 2.
alter policy acad_level_history_read on public.acad_level_history using (acad_is_mgmt() or acad_owns_swimmer(swimmer_id));
alter policy acad_lu_read on public.acad_levelups using (acad_is_mgmt() or acad_owns_swimmer(swimmer_id));
alter policy acad_lu_ins on public.acad_levelups with check (status = 'pending' and (acad_is_mgmt() or acad_owns_swimmer(swimmer_id)));
alter policy acad_lu_upd_coach on public.acad_levelups using (status = 'pending' and acad_owns_swimmer(swimmer_id)) with check (status = 'pending' and acad_owns_swimmer(swimmer_id));

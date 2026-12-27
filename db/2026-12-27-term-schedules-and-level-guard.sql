-- 1) Each term keeps its own schedule   2) Excel uploads (and their undo) never take back an approved level-up
-- Additive: acad_swimmers stays the live register; finished terms are copied to acad_term_schedules before anything overwrites them.

create table if not exists public.acad_terms (
  start_date date primary key, name text not null default 'Term', end_date date, kept_at timestamptz);
create table if not exists public.acad_term_schedules (
  term_start date not null references public.acad_terms(start_date) on update cascade on delete cascade,
  swimmer_id text not null, program text not null, coach_id text not null, name text not null, dob date, age text,
  level integer not null, sessions jsonb not null default '[]', start_date date, paid boolean,
  primary key (term_start, swimmer_id));
alter table public.acad_import_log add column if not exists kept_term date;

alter table public.acad_terms enable row level security;
alter table public.acad_term_schedules enable row level security;
revoke all on public.acad_terms, public.acad_term_schedules from anon, authenticated;
grant select on public.acad_terms, public.acad_term_schedules to authenticated;
drop policy if exists acad_terms_read on public.acad_terms;
create policy acad_terms_read on public.acad_terms for select to authenticated using ((select acad_role()) is not null);
-- only when the table has no rule yet: a later change limits it to management, and running this file again must not reopen it
do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'acad_term_schedules') then
    create policy acad_term_sched_read on public.acad_term_schedules for select to authenticated using (
      (select acad_is_mgmt()) or (select acad_my_coach_ids()) @> array[coach_id] or acad_session_coaches(sessions) && (select acad_my_coach_names()));
  end if;
end $$;

create or replace function public.acad_today() returns date language sql stable set search_path to 'public' as $$ select (now() at time zone 'Asia/Qatar')::date $$;

-- a term without an end date ends the day before the next one starts
create or replace function public.acad_term_end(t acad_terms) returns date language sql stable set search_path to 'public' as $$
  select coalesce(t.end_date, (select min(n.start_date) - 1 from acad_terms n where n.start_date > t.start_date)) $$;

create or replace function public.acad_copy_term(ts date) returns void language plpgsql security definer set search_path to 'public' as $$
begin
  insert into acad_term_schedules (term_start, swimmer_id, program, coach_id, name, dob, age, level, sessions, start_date, paid)
    select ts, s.id, s.program, s.coach_id, s.name, s.dob, s.age, s.level, s.sessions, s.start_date, s.paid from acad_swimmers s where s.active
    on conflict do nothing;
  update acad_terms set kept_at = now() where start_date = ts;
end $$;

-- runs before any schedule change: a finished term that isn't copied yet is copied first
create or replace function public.acad_keep_finished_terms() returns trigger language plpgsql security definer set search_path to 'public' as $$
declare t acad_terms;
begin
  for t in select * from acad_terms x where x.kept_at is null and acad_term_end(x) < acad_today() order by x.start_date for update loop
    perform acad_copy_term(t.start_date);
  end loop;
  return null;
end $$;
drop trigger if exists acad_swimmers_keep_terms on public.acad_swimmers;
create trigger acad_swimmers_keep_terms before insert or delete or update of sessions, coach_id, active, program, level, start_date, paid
  on public.acad_swimmers for each statement execute function acad_keep_finished_terms();

-- the terms typed in Admin settings are remembered, so a past term stays known after the settings move on
create or replace function public.acad_remember_term() returns trigger language plpgsql security definer set search_path to 'public' as $$
declare s date := nullif(new.value->>'start', '')::date; e date := nullif(new.value->>'end', '')::date; o date;
begin
  if new.key not in ('term', 'next_term') or s is null then return new; end if;
  if tg_op = 'UPDATE' then o := nullif(old.value->>'start', '')::date; end if;
  if o is not null and o <> s and abs(o - s) <= 14 and not exists (select 1 from acad_terms where start_date = s) then
    update acad_terms set start_date = s where start_date = o; -- a corrected start date, not a new term
  end if;
  insert into acad_terms (start_date, name, end_date) values (s, coalesce(nullif(new.value->>'name', ''), 'Term'), e)
    on conflict (start_date) do update set name = excluded.name, end_date = excluded.end_date;
  return new;
end $$;
drop trigger if exists acad_settings_terms on public.acad_settings;
create trigger acad_settings_terms after insert or update on public.acad_settings for each row execute function acad_remember_term();

insert into acad_terms (start_date, name, end_date)
  select (value->>'start')::date, coalesce(nullif(value->>'name', ''), 'Term'), nullif(value->>'end', '')::date
  from acad_settings where key in ('term', 'next_term') and nullif(value->>'start', '') is not null
  on conflict (start_date) do nothing;

-- next term's register uploaded early: the running term is copied and keeps showing until it ends
create or replace function public.acad_keep_current_term() returns date language plpgsql security definer set search_path to 'public' as $$
declare t acad_terms;
begin
  if not acad_is_admin() then raise exception 'Only an academy admin can do this'; end if;
  select * into t from acad_terms x where x.start_date <= acad_today() and acad_term_end(x) >= acad_today() order by x.start_date desc limit 1;
  if t.start_date is null or t.kept_at is not null then return null; end if;
  perform acad_copy_term(t.start_date); return t.start_date;
end $$;
create or replace function public.acad_release_term(ts date) returns void language plpgsql security definer set search_path to 'public' as $$
begin
  if not acad_is_admin() then raise exception 'Only an academy admin can do this'; end if;
  if exists (select 1 from acad_terms x where x.start_date = ts and acad_term_end(x) >= acad_today()) then
    delete from acad_term_schedules where term_start = ts; update acad_terms set kept_at = null where start_date = ts;
  end if;
end $$;

-- true when "sheet" is a level the swimmer already passed with an approved level-up that led to "cur"
create or replace function public.acad_level_is_old(sid text, cur integer, sheet integer, since timestamptz default null) returns boolean
  language sql stable set search_path to 'public' as $$
  select cur is distinct from sheet and exists (select 1 from acad_levelups a join acad_levelups b on b.swimmer_id = a.swimmer_id
    where a.swimmer_id = sid and a.status = 'approved' and b.status = 'approved' and a.from_level = sheet and b.to_level = cur
      and b.decided_at >= a.decided_at and (since is null or b.decided_at > since)) $$;

-- true when the swimmer graduated to the Pre-Team and the term of that approval isn't over (afterwards a new register may bring them back)
create or replace function public.acad_graduated(sid text, since timestamptz default null) returns boolean language sql stable set search_path to 'public' as $$
  select exists (select 1 from acad_levelups l where l.swimmer_id = sid and l.status = 'approved' and l.to_level = 0
    and case when since is not null then l.decided_at > since
        else not exists (select 1 from acad_terms t where t.start_date <= l.decided_at::date and acad_term_end(t) >= l.decided_at::date and acad_term_end(t) < acad_today()) end) $$;

create or replace function public.acad_apply_import(p jsonb) returns jsonb language plpgsql set search_path to 'public' as $function$
declare
  sw jsonb := coalesce(p->'swimmers', '[]'); ct jsonb := coalesce(p->'contacts', '[]'); lv text[] := array(select jsonb_array_elements_text(coalesce(p->'left', '[]')));
  ids text[]; added text[]; bs jsonb; bc jsonb; lid bigint; r jsonb; nm text; cur acad_swimmers; kept text[] := '{}'; kt date;
begin
  if not acad_is_admin() then raise exception 'Only an academy admin can import the register'; end if;
  if coalesce((p->>'keep_current')::boolean, false) then kt := acad_keep_current_term(); end if;
  ids := array(select x->>'id' from jsonb_array_elements(sw) x) || lv;
  added := array(select i from unnest(array(select x->>'id' from jsonb_array_elements(sw) x)) i where not exists (select 1 from acad_swimmers s where s.id = i));
  select coalesce(jsonb_agg(to_jsonb(s)), '[]') into bs from acad_swimmers s where s.id = any(ids);
  select coalesce(jsonb_agg(to_jsonb(c)), '[]') into bc from acad_contacts c where c.swimmer_id = any(array(select x->>'swimmer_id' from jsonb_array_elements(ct) x));
  select display_name into nm from acad_staff where user_id = auth.uid();
  for r in select * from jsonb_array_elements(sw) loop
    select * into cur from acad_swimmers where id = r->>'id';
    if found then
      if r ? 'level' and acad_level_is_old(cur.id, cur.level, (r->>'level')::int) then r := r || jsonb_build_object('level', cur.level); kept := kept || cur.id; end if;
      if not cur.active and coalesce((r->>'active')::boolean, false) and acad_graduated(cur.id) then
        r := r || jsonb_build_object('active', false, 'reg_status', cur.reg_status, 'level', cur.level); kept := kept || cur.id; end if;
    end if;
    perform acad__upsert('acad_swimmers', 'id', r || jsonb_build_object('updated_at', now()));
  end loop;
  for r in select * from jsonb_array_elements(ct) loop perform acad__upsert('acad_contacts', 'swimmer_id', r); end loop;
  if array_length(lv, 1) > 0 then update acad_swimmers set active = false, updated_at = now() where id = any(lv); end if;
  insert into acad_import_log (by_name, program, file, added, updated, left_count, added_ids, before_swimmers, before_contacts, kept_term)
    values (nm, coalesce(p->>'program', 'kids'), p->>'file', coalesce(array_length(added, 1), 0), jsonb_array_length(sw) - coalesce(array_length(added, 1), 0), coalesce(array_length(lv, 1), 0), added, bs, bc, kt)
    returning id into lid;
  insert into acad_settings (key, value) values ('last_import', jsonb_build_object('at', now(), 'by', nm, 'file', p->>'file', 'program', p->>'program', 'log', lid,
    'added', coalesce(array_length(added, 1), 0), 'updated', jsonb_array_length(sw) - coalesce(array_length(added, 1), 0), 'left', coalesce(array_length(lv, 1), 0)))
    on conflict (key) do update set value = excluded.value;
  return jsonb_build_object('log', lid, 'added', coalesce(array_length(added, 1), 0), 'updated', jsonb_array_length(sw) - coalesce(array_length(added, 1), 0), 'left', coalesce(array_length(lv, 1), 0),
    'levels_kept', (select count(distinct k) from unnest(kept) k), 'kept_term', kt,
    'saved_swimmers', (select count(*) from acad_swimmers s where s.id = any(array(select x->>'id' from jsonb_array_elements(sw) x))),
    'saved_contacts', (select count(*) from acad_contacts c where c.swimmer_id = any(array(select x->>'swimmer_id' from jsonb_array_elements(ct) x))));
end $function$;

create or replace function public.acad_undo_import(lid bigint) returns jsonb language plpgsql set search_path to 'public' as $function$
declare L acad_import_log; r jsonb; n int := 0; cur acad_swimmers;
begin
  if not acad_is_admin() then raise exception 'Only an academy admin can undo an import'; end if;
  select * into L from acad_import_log where id = lid for update;
  if L.id is null then raise exception 'Import not found'; end if;
  if L.undone_at is not null then raise exception 'This import was already undone'; end if;
  for r in select * from jsonb_array_elements(L.before_swimmers) loop
    select * into cur from acad_swimmers where id = r->>'id';
    if found then -- level-ups approved after the upload stay
      if acad_level_is_old(cur.id, cur.level, (r->>'level')::int, L.at) then r := r || jsonb_build_object('level', cur.level, 'last', cur.last); end if;
      if not cur.active and coalesce((r->>'active')::boolean, false) and acad_graduated(cur.id, L.at) then r := r || jsonb_build_object('active', false, 'reg_status', cur.reg_status); end if;
    end if;
    perform acad__upsert('acad_swimmers', 'id', r); n := n + 1;
  end loop;
  for r in select * from jsonb_array_elements(L.before_contacts) loop perform acad__upsert('acad_contacts', 'swimmer_id', r); end loop;
  if array_length(L.added_ids, 1) > 0 then update acad_swimmers set active = false, updated_at = now() where id = any(L.added_ids); end if;
  if L.kept_term is not null then perform acad_release_term(L.kept_term); end if;
  update acad_import_log set undone_at = now(), undone_by = auth.uid() where id = lid;
  return jsonb_build_object('restored', n, 'switched_off', coalesce(array_length(L.added_ids, 1), 0));
end $function$;

revoke all on function acad_copy_term(date), acad_keep_finished_terms(), acad_remember_term(), acad_keep_current_term(), acad_release_term(date),
  acad_level_is_old(text, integer, integer, timestamptz), acad_graduated(text, timestamptz), acad_today(), acad_term_end(acad_terms) from public, anon, authenticated;
grant execute on function acad_keep_current_term(), acad_release_term(date), acad_level_is_old(text, integer, integer, timestamptz), acad_graduated(text, timestamptz), acad_today(), acad_term_end(acad_terms) to authenticated;

-- copy Term 1 (ended 17 Dec 2026) now, before the Term 2 register arrives
do $$ declare t acad_terms; begin
  for t in select * from acad_terms x where x.kept_at is null and acad_term_end(x) < acad_today() loop perform acad_copy_term(t.start_date); end loop;
end $$;

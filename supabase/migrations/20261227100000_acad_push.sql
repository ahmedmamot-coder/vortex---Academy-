-- Phone alerts that arrive when the app is closed.
-- acad_notifications (already filled by the acad_notify_* triggers) is the queue: once a minute, anything due is handed to the
-- acad-push function, which sends it to the devices of the people who already see that notification in the app.
create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron;

create table public.acad_push_devices (
  endpoint text primary key,
  user_id uuid not null references public.acad_staff(user_id) on delete cascade,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index acad_push_devices_user on public.acad_push_devices(user_id);
create table public.acad_push_keys (id int primary key default 1 check (id = 1), public_key text not null, private_key text not null, created_at timestamptz not null default now());
alter table public.acad_push_devices enable row level security;
alter table public.acad_push_keys enable row level security;
revoke all on public.acad_push_devices, public.acad_push_keys from anon, authenticated;
grant all on public.acad_push_devices, public.acad_push_keys to service_role;

-- everything that exists today counts as already sent; new rows start as null = waiting
alter table public.acad_notifications add column pushed_at timestamptz default now();
alter table public.acad_notifications alter column pushed_at drop default;
create index acad_notifications_unpushed on public.acad_notifications(created_at) where pushed_at is null;

-- called by the app: this device belongs to whoever is signed in on it now
create function public.acad_push_save(p_endpoint text, p_p256dh text, p_auth text) returns void
language plpgsql security definer set search_path to 'public' as $$
begin
  if acad_role() is null then raise exception 'Not allowed'; end if;
  -- only the browsers' own push services, so the server can't be pointed at any other address
  if length(p_endpoint) > 1000 or p_endpoint !~ '^https://(fcm\.googleapis\.com|[a-z0-9.-]+\.push\.apple\.com|[a-z0-9.-]+\.push\.services\.mozilla\.com|[a-z0-9.-]+\.notify\.windows\.com)/'
     or coalesce(length(p_p256dh), 0) not between 1 and 200 or coalesce(length(p_auth), 0) not between 1 and 100 then raise exception 'Bad device'; end if;
  insert into acad_push_devices(endpoint, user_id, p256dh, auth) values (p_endpoint, auth.uid(), p_p256dh, p_auth)
    on conflict (endpoint) do update set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth, updated_at = now();
  delete from acad_push_devices where endpoint in (select endpoint from acad_push_devices where user_id = auth.uid() order by updated_at desc offset 10);
end $$;
create function public.acad_push_remove(p_endpoint text) returns void
language sql security definer set search_path to 'public' as $$
  delete from acad_push_devices where endpoint = p_endpoint and user_id = auth.uid();
$$;

-- Finished reports come in runs (a coach completes 20 in a row), so they wait until that person has paused for 3 minutes
-- (15 at most) and go out as one alert. Everything else is due at once.
create function public.acad_push_due() returns setof bigint
language sql stable security definer set search_path to 'public' as $$
  select id from (
    select id, kind, max(created_at) over w as newest, min(created_at) over w as oldest from acad_notifications
    where pushed_at is null and created_at > now() - interval '6 hours' window w as (partition by kind, actor)) q
  where kind <> 'report_done' or newest <= now() - interval '3 minutes' or oldest <= now() - interval '15 minutes';
$$;

-- hands out each due notification once, as ready-made alerts per device
create function public.acad_push_claim() returns table(endpoint text, p256dh text, auth text, payload jsonb)
language plpgsql security definer set search_path to 'public' as $$
#variable_conflict use_column
begin
  update acad_notifications set pushed_at = now() where pushed_at is null and created_at <= now() - interval '6 hours'; -- too old to be useful
  return query
  with due as (select n.id from acad_notifications n where n.pushed_at is null and n.id in (select acad_push_due()) for update skip locked),
  cl as (update acad_notifications n set pushed_at = now() from due where n.id = due.id returning n.id, n.audience, n.coach_id, n.kind, n.title, n.body, n.actor),
  aud as ( -- same people as in the app: management, and the coach it is about
    select s.user_id, cl.id, cl.kind, cl.title, cl.body, cl.actor from cl join acad_staff s on s.active and s.role in ('supervisor', 'manager', 'admin') where cl.audience in ('mgmt', 'all')
    union
    select s.user_id, cl.id, cl.kind, cl.title, cl.body, cl.actor from cl join acad_coaches c on c.id = cl.coach_id join acad_staff s on s.user_id = c.user_id and s.active where cl.audience in ('coach', 'all')),
  uniq as (select user_id, kind, actor, title, body, max(id) as id from aud where actor is distinct from user_id group by 1, 2, 3, 4, 5),
  grp as (
    select user_id, kind, count(*) as n, max(id) as id, (array_agg(title order by id))[1] as title, (array_agg(body order by id))[1] as body,
      (array_agg(case when kind = 'report_done' or kind like 'levelup%' then split_part(title, ' · ', 2) else body end order by id))[1:3] as names
    from uniq group by user_id, kind, actor)
  select d.endpoint, d.p256dh, d.auth, jsonb_build_object('tag', g.kind || '-' || g.id, 'n', case when g.n = 1 then g.id::text else 'all' end,
    'title', case when g.n = 1 then g.title else case g.kind
      when 'report_done' then split_part(g.title, ' completed a report', 1) || ' completed ' || g.n || ' reports'
      when 'levelup_request' then g.n || ' level-up requests'
      when 'levelup_approved' then g.n || ' level-ups approved'
      when 'levelup_declined' then g.n || ' level-ups not approved'
      when 'plan_submitted' then split_part(g.title, ' submitted a lesson plan', 1) || ' submitted ' || g.n || ' lesson plans'
      when 'plan_reviewed' then g.n || ' lesson plans reviewed'
      else g.title || ' (+' || g.n - 1 || ' more)' end end,
    'body', left(case when g.n = 1 then g.body else array_to_string(g.names, ', ') || case when g.n > 3 then ' and ' || g.n - 3 || ' more' else '' end end, 500))
  from grp g join acad_push_devices d on d.user_id = g.user_id;
end $$;

create function public.acad_push_tick() returns void
language plpgsql security definer set search_path to 'public' as $$
begin
  if not exists (select 1 from acad_push_due()) then return; end if;
  if not exists (select 1 from acad_push_devices) then
    update acad_notifications set pushed_at = now() where pushed_at is null and id in (select acad_push_due()); return;
  end if;
  perform net.http_post(url := 'https://qhrpwiakobgcxfmcoyfg.supabase.co/functions/v1/acad-push', body := '{"action":"run"}'::jsonb, timeout_milliseconds := 30000);
end $$;

revoke execute on function public.acad_push_save(text, text, text), public.acad_push_remove(text), public.acad_push_due(), public.acad_push_claim(), public.acad_push_tick() from public, anon, authenticated;
grant execute on function public.acad_push_save(text, text, text), public.acad_push_remove(text) to authenticated;
grant execute on function public.acad_push_claim() to service_role;

select cron.schedule('acad-push', '* * * * *', 'select public.acad_push_tick()');
select cron.schedule('acad-push-tidy', '17 1 * * *', $$delete from cron.job_run_details where end_time < now() - interval '3 days' and jobid in (select jobid from cron.job where jobname like 'acad-push%')$$);

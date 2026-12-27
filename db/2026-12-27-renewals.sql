-- Renewal and payment marks, one row per swimmer per term, so last term's payment never counts for the new term.
create table if not exists public.acad_renewals (
  term_key text not null,
  swimmer_id text not null references public.acad_swimmers(id) on delete cascade,
  term_name text,
  status text check (status in ('renewed', 'not_coming')),
  paid boolean,
  note text,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  primary key (term_key, swimmer_id)
);
create index if not exists acad_renewals_swimmer on public.acad_renewals (swimmer_id);
alter table public.acad_renewals enable row level security;
revoke all on public.acad_renewals from anon, authenticated;
grant select, insert, update, delete on public.acad_renewals to authenticated;
drop policy if exists acad_renewals_mgmt on public.acad_renewals;
create policy acad_renewals_mgmt on public.acad_renewals for all to authenticated
  using ((select acad_is_mgmt())) with check ((select acad_is_mgmt()));

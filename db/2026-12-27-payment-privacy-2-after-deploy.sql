-- The tables that hold payment details become management only. Run once the app update is live.
alter policy acad_swimmers_rw on public.acad_swimmers using ((select acad_is_mgmt())) with check ((select acad_is_mgmt()));
drop policy if exists acad_swimmers_shared_read on public.acad_swimmers;
drop policy if exists acad_swimmers_camp_read on public.acad_swimmers;
drop policy if exists acad_camp_coach_read on public.acad_camp_bookings;
alter policy acad_term_sched_read on public.acad_term_schedules using ((select acad_is_mgmt()));

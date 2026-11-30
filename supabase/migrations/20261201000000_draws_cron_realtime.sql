-- =====================================================================
-- Phase 4: draws run on a schedule, and everyone watching sees them live
-- (HANDOFF §7.3, §8.3). Idempotent.
--
-- Before: a due draw only ran when someone next asked for draws_overview().
-- Now pg_cron runs every due draw each minute; draws_overview() still runs
-- them too (harmless fallback, _run_draw is once-only per round).
--
-- Live wheels: clients subscribe to changes on draw_rounds through Supabase
-- Realtime and then refetch draws_overview(). draw_rounds holds nothing
-- private (titles, points, status, times — already public through
-- draws_overview), so it becomes publicly readable. draw_winners stays
-- admin-only: it holds full phone numbers and prize codes.
-- =====================================================================

-- Runs every counting round whose time has come. Returns how many rounds it ran.
create or replace function public.run_due_draws()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_round_id uuid;
  v_count    integer := 0;
begin
  for v_round_id in
    select r.id
      from public.draw_rounds r
     where r.status = 'counting' and r.draw_at <= now()
     order by r.draw_at
  loop
    perform public._run_draw(v_round_id);
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

revoke execute on function public.run_due_draws() from public, anon, authenticated;

-- Every minute. cron.schedule() with a job name replaces an existing job of that name.
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron with schema pg_catalog;
    perform cron.schedule('fw-run-due-draws', '* * * * *', 'select public.run_due_draws()');
  else
    raise notice 'pg_cron is not available: due draws keep running lazily from draws_overview()';
  end if;
end $$;

-- Rounds are public (no personal data), so anyone can receive their changes live.
drop policy if exists "draw_rounds: public read" on public.draw_rounds;
create policy "draw_rounds: public read" on public.draw_rounds
  for select to anon, authenticated using (true);

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables
                      where pubname = 'supabase_realtime'
                        and schemaname = 'public' and tablename = 'draw_rounds') then
    alter publication supabase_realtime add table public.draw_rounds;
  end if;
end $$;

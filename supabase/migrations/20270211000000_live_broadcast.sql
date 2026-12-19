-- Live updates through Realtime Broadcast instead of Postgres Changes.
--
-- Before: every open app listened with postgres_changes on ads, coupons, rewards and draw_rounds.
-- Realtime then pulls the WAL non-stop and checks RLS for every subscriber on every change.
-- After: one tiny public message per changed statement ("this table changed"), sent from a
-- trigger. The app refetches through its normal RPCs, a few seconds apart on each device so a
-- change never makes every open app hit the database in the same second.
--
-- The payload carries no row data (only the table name), so the topic can stay public.
-- The tables stay in the supabase_realtime publication for now: installed Android builds still
-- use postgres_changes. Remove them once those builds are gone:
--   alter publication supabase_realtime drop table public.ads, public.coupons, public.rewards, public.draw_rounds;
-- Re-runnable.

create or replace function public._live_broadcast()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- realtime.send never raises (it logs its own errors), so a Realtime problem cannot fail the write.
  perform realtime.send(jsonb_build_object('t', tg_table_name), 'changed', 'fw-live', false);
  return null;
end;
$$;
revoke execute on function public._live_broadcast() from public, anon, authenticated;

do $$
declare
  t text;
begin
  if to_regprocedure('realtime.send(jsonb,text,text,boolean)') is null then
    raise notice 'realtime.send missing: live broadcast triggers not created';
    return;
  end if;
  foreach t in array array['ads', 'coupons', 'rewards', 'draw_rounds'] loop
    execute format('drop trigger if exists %I on public.%I', t || '_live_broadcast', t);
    execute format(
      'create trigger %I after insert or update or delete on public.%I
         for each statement execute function public._live_broadcast()',
      t || '_live_broadcast', t);
  end loop;
end;
$$;

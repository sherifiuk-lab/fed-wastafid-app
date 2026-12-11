-- =====================================================================
-- Migration 50: tell every member about «سؤال النهارده».
--   daily_question_notices: one row per Cairo day, so each day's question is announced once
--   only (an edit, «اللي بعده» or a second cron run sends nothing new).
--   send_daily_question_notice(): from 10:00 Cairo time, one INSERT … SELECT for all members
--   (the same waves as admin_broadcast(), no per-member loop). Quiet hours and muting still
--   apply through the user_notifications triggers.
--   pg_cron runs it every hour; it does nothing before 10:00 or once today's notice is out.
-- Re-runnable; nothing is renamed or removed (HANDOFF §0 rule 6).
-- =====================================================================

create table if not exists public.daily_question_notices (
  day         date primary key,
  question_id uuid references public.daily_questions (id) on delete set null,
  sent        integer not null default 0,
  created_at  timestamptz not null default now()
);
alter table public.daily_question_notices enable row level security;
drop policy if exists "daily_question_notices: admin all" on public.daily_question_notices;
create policy "daily_question_notices: admin all" on public.daily_question_notices
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

create or replace function public.send_daily_question_notice(p_force boolean default false)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_day  date := public._cairo_today();
  v_hour int  := extract(hour from now() at time zone 'Africa/Cairo')::int;
  v_q    public.daily_questions;
  v_n    integer;
begin
  if not p_force and (v_hour < 10 or v_hour >= 22) then
    return 0;
  end if;
  select * into v_q from public.daily_questions q where q.id = public._question_for(v_day);
  if not found then
    return 0;
  end if;
  -- Claim the day first: a second run (or an overlapping one) stops here.
  insert into public.daily_question_notices (day, question_id) values (v_day, v_q.id)
  on conflict (day) do nothing;
  if not found then
    return 0;
  end if;
  insert into public.user_notifications (phone, kind, title, body, data, push_at)
  select w.phone, 'system', 'سؤال النهارده 💭', v_q.body,
         jsonb_build_object('route', '/khawater', 'question', v_q.id),
         now() + public._wave_delay(w.n, w.total)
    from public._wave_members(null) w;
  get diagnostics v_n = row_count;
  update public.daily_question_notices set sent = v_n where day = v_day;
  return v_n;
end;
$$;

revoke execute on function public.send_daily_question_notice(boolean) from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('fw-daily-question', '3 * * * *', 'select public.send_daily_question_notice()');
  end if;
end $$;

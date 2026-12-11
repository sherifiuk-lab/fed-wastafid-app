-- One streak (refinement item 5).
-- There were two «days in a row» streaks, each paying +5 every 7th day: the daily check-in
-- (opening the app, shown 🔥 on Home) and «ميلادي» attendance (30 minutes a day). Now:
--   * The daily check-in is the only streak, for every member, and it gets the monthly freeze
--     (one missed day a month does not break it) that «ميلادي» had.
--   * «ميلادي» keeps today's attendance, its daily point and the monthly challenge, but no
--     longer pays its own 7-day bonus or uses the freeze.
--   * Nobody loses a streak: a member whose «ميلادي» streak was longer keeps the longer one.
-- Names, arguments and returned fields of daily_checkin and presence_ping are unchanged
-- (daily_checkin also returns «frozen»). Re-runnable.

create or replace function public.daily_checkin(p_phone text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_today  date := public._cairo_today();
  v_month  date := date_trunc('month', (public._cairo_today() - 1)::timestamp)::date;
  v_prev   integer;
  v_frozen boolean := false;
  v_streak integer;
  v_award  integer;
  v_row    public.daily_checkins;
begin
  perform public._require_me(p_phone);
  select * into v_row from public.daily_checkins c where c.phone = p_phone and c.day = v_today;
  if found then
    return jsonb_build_object('already', true, 'streak', v_row.streak, 'awarded', 0);
  end if;
  select c.streak into v_prev from public.daily_checkins c where c.phone = p_phone and c.day = v_today - 1;
  if v_prev is null then
    -- One missed day a month does not break the streak (the «freeze»).
    select c.streak into v_prev from public.daily_checkins c where c.phone = p_phone and c.day = v_today - 2;
    if v_prev is not null then
      insert into public.streak_freezes (phone, month, day)
      values (p_phone, v_month, v_today - 1)
      on conflict do nothing;
      if found then
        v_frozen := true;
      else
        v_prev := null;
      end if;
    end if;
  end if;
  v_streak := coalesce(v_prev, 0) + 1;
  v_award := greatest(0, public._setting_int('points_per_checkin', 1))
           + case when v_streak % 7 = 0 then greatest(0, public._setting_int('streak_bonus', 5)) else 0 end;
  insert into public.daily_checkins (phone, day, streak, awarded)
  values (p_phone, v_today, v_streak, v_award)
  on conflict do nothing;
  if not found then
    return jsonb_build_object('already', true, 'streak', v_streak, 'awarded', 0);
  end if;
  if v_award > 0 then
    update public.members set points = points + v_award where phone = p_phone;
  end if;
  delete from public.daily_checkins where day < v_today - 30;
  return jsonb_build_object('already', false, 'streak', v_streak, 'awarded', v_award,
                            'bonus', v_streak % 7 = 0, 'frozen', v_frozen);
end;
$$;

create or replace function public.presence_ping(p_phone text, p_seconds integer, p_device text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_today    date := public._cairo_today();
  v_need     integer := least(120, greatest(5, public._setting_int('presence_daily_minutes', 30))) * 60;
  v_member   public.members;
  v_row      public.presence_days;
  v_claimed  text;
  v_elapsed  integer;
  v_credit   integer;
  v_prev     integer;
  v_streak   integer;
  v_award    integer := 0;
  v_newly    boolean := false;
  v_target   integer := greatest(1, public._setting_int('monthly_challenge_days', 20));
  v_cpts     integer := greatest(0, public._setting_int('monthly_challenge_points', 10));
  v_month    date := date_trunc('month', public._cairo_today()::timestamp)::date;
  v_challenge boolean := false;
begin
  perform public._require_me(p_phone);
  if public._setting_int('birthday_enabled', 1) = 0 then
    return jsonb_build_object('ok', false, 'reason', 'disabled');
  end if;
  select * into v_member from public.members m where m.phone = p_phone;
  if v_member.birth_month is null then
    return jsonb_build_object('ok', false, 'reason', 'no_birthday');
  end if;
  if p_device is null or p_device !~ '^[A-Za-z0-9-]{8,64}$' then
    return jsonb_build_object('ok', false, 'reason', 'device');
  end if;

  select d.phone into v_claimed from public.device_uses d
   where d.kind = 'presence' and d.target = v_today::text and d.device_id = p_device;
  if v_claimed is not null and v_claimed <> p_phone then
    return jsonb_build_object('ok', false, 'reason', 'device');
  end if;

  select * into v_row from public.presence_days r where r.phone = p_phone and r.day = v_today for update;
  if not found then
    insert into public.presence_days (phone, day) values (p_phone, v_today)
    on conflict do nothing;
    select * into v_row from public.presence_days r where r.phone = p_phone and r.day = v_today for update;
    delete from public.device_uses where kind = 'presence' and target < (v_today - 2)::text;
  end if;
  insert into public.device_uses (kind, target, device_id, phone)
  values ('presence', v_today::text, p_device, p_phone)
  on conflict do nothing;

  -- Never credit more than the time that really passed since the last ping (plus a little slack).
  v_elapsed := case when v_row.last_ping_at is null then 360
                    else least(360, greatest(0, extract(epoch from now() - v_row.last_ping_at)::int) + 10) end;
  v_credit := least(least(360, greatest(0, coalesce(p_seconds, 0))), v_elapsed);

  update public.presence_days
     set seconds = seconds + v_credit, last_ping_at = now()
   where phone = p_phone and day = v_today
   returning * into v_row;

  if not v_row.counted and v_row.seconds >= v_need then
    -- The days-in-a-row streak and its freeze now live on the daily check-in (one streak);
    -- this one is kept only as a record of attendance days in a row.
    select r.streak into v_prev from public.presence_days r
     where r.phone = p_phone and r.day = v_today - 1 and r.counted;
    v_streak := coalesce(v_prev, 0) + 1;
    -- The day's point stays; the every-7-days bonus is paid once, by the daily check-in.
    v_award := greatest(0, public._setting_int('presence_points', 1));
    update public.presence_days set counted = true, streak = v_streak
     where phone = p_phone and day = v_today
     returning * into v_row;
    if v_award > 0 then
      update public.members set points = points + v_award where phone = p_phone;
    end if;
    v_newly := true;
    -- Monthly challenge: reaching the target days this month pays once.
    if (select count(*) from public.presence_days r
         where r.phone = p_phone and r.counted and r.day >= v_month) >= v_target then
      insert into public.challenge_awards (phone, month, awarded)
      values (p_phone, v_month, v_cpts)
      on conflict do nothing;
      if found then
        v_challenge := true;
        if v_cpts > 0 then
          update public.members set points = points + v_cpts where phone = p_phone;
          v_award := v_award + v_cpts;
        end if;
      end if;
    end if;
  end if;

  return jsonb_build_object('ok', true, 'seconds', v_row.seconds, 'required', v_need,
                            'counted', v_row.counted, 'newly', v_newly,
                            'streak', v_row.streak, 'awarded', v_award,
                            'challenge', v_challenge);
end;
$$;

-- Nobody loses a streak: where «ميلادي»'s current streak is longer, the check-in takes it.
-- (Only today's or yesterday's rows matter; running this again changes nothing.)
with presence as (
  select distinct on (r.phone) r.phone, r.streak
    from public.presence_days r
   where r.counted and r.day >= public._cairo_today() - 1
   order by r.phone, r.day desc
), checkin as (
  select distinct on (c.phone) c.phone, c.day, c.streak
    from public.daily_checkins c
   where c.day >= public._cairo_today() - 1
   order by c.phone, c.day desc
)
update public.daily_checkins d
   set streak = p.streak
  from checkin c join presence p on p.phone = c.phone
 where d.phone = c.phone and d.day = c.day and p.streak > d.streak;

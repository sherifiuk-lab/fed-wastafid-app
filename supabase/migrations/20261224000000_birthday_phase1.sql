-- =====================================================================
-- Migration 25: «ميلادي», phase 1 (no prizes promised, see docs/BIRTHDAY.md).
--   1. members.birth_day / birth_month / birth_year (year optional) and set_my_birthday():
--      written once, never changed by the member.
--   2. presence_days + presence_ping(): active minutes per (Cairo) day, counted on the server.
--      A day counts at presence_daily_minutes; points and a weekly streak bonus follow.
--   3. my_birthday() for the member's own screen, birthday_stats() for the community numbers
--      (groups under 10 people are never shown, so nobody can be picked out).
-- Re-runnable; nothing is renamed or removed (HANDOFF §0 rule 6).
-- =====================================================================

alter table public.members add column if not exists birth_day smallint;
alter table public.members add column if not exists birth_month smallint;
alter table public.members add column if not exists birth_year smallint;
alter table public.members add column if not exists birthday_set_at timestamptz;

alter table public.members drop constraint if exists members_birth_check;
alter table public.members add constraint members_birth_check check (
  (birth_day is null and birth_month is null and birth_year is null)
  or (birth_day between 1 and 31 and birth_month between 1 and 12
      and (birth_year is null or birth_year between 1900 and 2100)));

insert into public.settings (key, value) values
  ('birthday_points', '5'::jsonb),
  ('presence_daily_minutes', '30'::jsonb),
  ('presence_points', '1'::jsonb),
  ('presence_streak_bonus', '5'::jsonb)
on conflict (key) do nothing;

-- One device counts for one member per day (a second member on the same phone is not counted).
alter table public.device_uses drop constraint if exists device_uses_kind_check;
alter table public.device_uses add constraint device_uses_kind_check
  check (kind in ('draw', 'coupon', 'presence'));

create table if not exists public.presence_days (
  phone        text        not null,
  day          date        not null,
  seconds      integer     not null default 0,
  counted      boolean     not null default false,
  streak       integer     not null default 0,
  last_ping_at timestamptz,
  primary key (phone, day)
);
alter table public.presence_days enable row level security;
drop policy if exists "presence_days: admin all" on public.presence_days;
create policy "presence_days: admin all" on public.presence_days
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- ---------------------------------------------------------------------
-- 1. The birthday itself
-- ---------------------------------------------------------------------

create or replace function public.set_my_birthday(
  p_phone text, p_day integer, p_month integer, p_year integer default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_member public.members;
  v_pts    integer := greatest(0, public._setting_int('birthday_points', 5));
begin
  perform public._require_me(p_phone);
  select * into v_member from public.members m where m.phone = p_phone for update;
  if v_member.birth_month is not null then
    raise exception 'تاريخ ميلادك اتسجّل قبل كده ومبيتغيّرش';
  end if;
  begin
    -- 2000 is a leap year, so 29 February is accepted; a given year must fit the date too.
    perform make_date(coalesce(p_year, 2000), p_month, p_day);
  exception when others then
    raise exception 'تاريخ الميلاد مش صحيح';
  end;
  if p_year is not null and (p_year < 1900 or p_year > extract(year from public._cairo_today())::int) then
    raise exception 'سنة الميلاد مش صحيحة';
  end if;
  update public.members
     set birth_day = p_day, birth_month = p_month, birth_year = p_year,
         birthday_set_at = now(), points = points + v_pts
   where phone = p_phone;
  return jsonb_build_object('ok', true, 'awarded', v_pts, 'points', v_member.points + v_pts);
end;
$$;

-- ---------------------------------------------------------------------
-- 2. Presence: active seconds per Cairo day, counted here, never on the phone
-- ---------------------------------------------------------------------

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
begin
  perform public._require_me(p_phone);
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
    select r.streak into v_prev from public.presence_days r
     where r.phone = p_phone and r.day = v_today - 1 and r.counted;
    v_streak := coalesce(v_prev, 0) + 1;
    v_award := greatest(0, public._setting_int('presence_points', 1))
             + case when v_streak % 7 = 0 then greatest(0, public._setting_int('presence_streak_bonus', 5)) else 0 end;
    update public.presence_days set counted = true, streak = v_streak
     where phone = p_phone and day = v_today
     returning * into v_row;
    if v_award > 0 then
      update public.members set points = points + v_award where phone = p_phone;
    end if;
    v_newly := true;
  end if;

  return jsonb_build_object('ok', true, 'seconds', v_row.seconds, 'required', v_need,
                            'counted', v_row.counted, 'newly', v_newly,
                            'streak', v_row.streak, 'awarded', v_award);
end;
$$;

-- ---------------------------------------------------------------------
-- 3. The member's own numbers
-- ---------------------------------------------------------------------

create or replace function public.my_birthday(p_phone text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_today date := public._cairo_today();
  v_m      public.members;
  v_row    public.presence_days;
  v_y      integer := extract(year from public._cairo_today())::int;
  v_next   date;
  v_streak integer := 0;
  v_need   integer := least(120, greatest(5, public._setting_int('presence_daily_minutes', 30))) * 60;
begin
  perform public._require_me(p_phone);
  select * into v_m from public.members m where m.phone = p_phone;
  select * into v_row from public.presence_days r where r.phone = p_phone and r.day = v_today;
  if found and v_row.counted then
    v_streak := v_row.streak;
  else
    select r.streak into v_streak from public.presence_days r
     where r.phone = p_phone and r.day = v_today - 1 and r.counted;
    v_streak := coalesce(v_streak, 0);
  end if;
  if v_m.birth_month is not null then
    -- 29 February falls on 28 February in years without one.
    v_next := case when v_m.birth_month = 2 and v_m.birth_day = 29
                        and not (v_y % 4 = 0 and (v_y % 100 <> 0 or v_y % 400 = 0))
                   then make_date(v_y, 2, 28) else make_date(v_y, v_m.birth_month, v_m.birth_day) end;
    if v_next < v_today then
      v_y := v_y + 1;
      v_next := case when v_m.birth_month = 2 and v_m.birth_day = 29
                          and not (v_y % 4 = 0 and (v_y % 100 <> 0 or v_y % 400 = 0))
                     then make_date(v_y, 2, 28) else make_date(v_y, v_m.birth_month, v_m.birth_day) end;
    end if;
  end if;
  return jsonb_build_object(
    'set', v_m.birth_month is not null,
    'day', v_m.birth_day, 'month', v_m.birth_month, 'year', v_m.birth_year,
    'days_left', case when v_next is null then null else v_next - v_today end,
    'seconds', coalesce(v_row.seconds, 0), 'required', v_need,
    'counted', coalesce(v_row.counted, false), 'streak', v_streak,
    'total_days', (select count(*) from public.presence_days r where r.phone = p_phone and r.counted));
end;
$$;

-- Community numbers: whole groups only, and none under 10 people.
create or replace function public.birthday_stats(p_phone text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_me public.members;
begin
  perform public._require_me(p_phone);
  select * into v_me from public.members m where m.phone = p_phone;
  return jsonb_build_object(
    'registered', (select count(*) from public.members m where m.birth_month is not null),
    'counted_today', (select case when count(*) >= 10 then count(*) end
                        from public.presence_days r where r.day = public._cairo_today() and r.counted),
    'my_date_count', (select case when count(*) >= 10 then count(*) end
                        from public.members m
                       where v_me.birth_month is not null
                         and m.birth_month = v_me.birth_month and m.birth_day = v_me.birth_day),
    'top_dates', coalesce((
      select jsonb_agg(jsonb_build_object('day', t.birth_day, 'month', t.birth_month, 'count', t.n)
                       order by t.n desc, t.birth_month, t.birth_day)
        from (select m.birth_day, m.birth_month, count(*) as n
                from public.members m where m.birth_month is not null
               group by 1, 2 having count(*) >= 10
               order by count(*) desc, m.birth_month, m.birth_day limit 5) t), '[]'::jsonb),
    'governorate_top', coalesce((
      select jsonb_agg(jsonb_build_object('day', t.birth_day, 'month', t.birth_month, 'count', t.n)
                       order by t.n desc, t.birth_month, t.birth_day)
        from (select m.birth_day, m.birth_month, count(*) as n
                from public.members m
               where m.birth_month is not null and v_me.governorate is not null
                 and m.governorate = v_me.governorate
               group by 1, 2 having count(*) >= 10
               order by count(*) desc, m.birth_month, m.birth_day limit 3) t), '[]'::jsonb));
end;
$$;

revoke execute on function public.set_my_birthday(text, integer, integer, integer) from public, anon, authenticated;
grant execute on function public.set_my_birthday(text, integer, integer, integer) to anon, authenticated;
revoke execute on function public.presence_ping(text, integer, text) from public, anon, authenticated;
grant execute on function public.presence_ping(text, integer, text) to anon, authenticated;
revoke execute on function public.my_birthday(text) from public, anon, authenticated;
grant execute on function public.my_birthday(text) to anon, authenticated;
revoke execute on function public.birthday_stats(text) from public, anon, authenticated;
grant execute on function public.birthday_stats(text) to anon, authenticated;

-- ---------------------------------------------------------------------
-- 4. Erasing a member also removes the birthday numbers and the device marks
-- ---------------------------------------------------------------------

create or replace function public._erase_member(p_phone text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from public.member_sessions    where phone = p_phone;
  delete from public.push_tokens        where phone = p_phone;
  delete from public.user_notifications where phone = p_phone;
  delete from public.daily_checkins     where phone = p_phone;
  delete from public.presence_days      where phone = p_phone;
  delete from public.device_uses        where phone = p_phone;
  delete from public.follows            where follower_phone = p_phone or advertiser_phone = p_phone;
  delete from public.coupon_redemptions where phone = p_phone;
  delete from public.coupons            where owner_phone = p_phone;
  delete from public.ads                where owner_phone = p_phone;
  delete from public.ad_upload_tickets  where phone = p_phone;
  delete from public.reward_requests    where owner_phone = p_phone;
  update public.rewards set owner_phone = null where owner_phone = p_phone;
  delete from public.contacts           where owner_phone = p_phone;
  delete from public.ad_opens           where sharer_phone = p_phone;
  delete from public.referral_signups   where new_phone = p_phone or inviter_phone = p_phone;
  delete from public.draw_entries
   where phone = p_phone
     and round_id in (select r.id from public.draw_rounds r where r.status in ('open', 'counting'));
  delete from public.claims             where member_phone = p_phone;
  delete from public.members            where phone = p_phone;
end;
$$;

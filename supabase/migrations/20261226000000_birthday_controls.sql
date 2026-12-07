-- =====================================================================
-- Migration 27: «ميلادي» controls.
--   1. birthday_enabled (settings, 1 = on): the admin can switch the whole feature off when the
--      database is under load. my_birthday() says whether it is on, so the app hides the button.
--   2. admin_reset_birthday(): clears a wrong birthday so the member can enter it again.
--   3. The daily job also removes presence rows older than 400 days.
-- Re-runnable; nothing is renamed or removed (HANDOFF §0 rule 6).
-- =====================================================================

insert into public.settings (key, value) values ('birthday_enabled', '1'::jsonb)
on conflict (key) do nothing;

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
  if public._setting_int('birthday_enabled', 1) = 0 then
    raise exception 'ميلادي متوقفة مؤقتًا';
  end if;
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

create or replace function public.my_birthday(p_phone text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_today  date := public._cairo_today();
  v_m      public.members;
  v_row    public.presence_days;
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
    v_next := public._next_birthday(v_m.birth_day, v_m.birth_month, v_today);
  end if;
  return jsonb_build_object(
    'enabled', public._setting_int('birthday_enabled', 1) <> 0,
    'set', v_m.birth_month is not null,
    'day', v_m.birth_day, 'month', v_m.birth_month, 'year', v_m.birth_year,
    'days_left', case when v_next is null then null else v_next - v_today end,
    'seconds', coalesce(v_row.seconds, 0), 'required', v_need,
    'counted', coalesce(v_row.counted, false), 'streak', v_streak,
    'total_days', (select count(*) from public.presence_days r where r.phone = p_phone and r.counted),
    'gift_claimed', exists (select 1 from public.birthday_gifts g
                             where g.phone = p_phone and g.year = extract(year from v_today)::int),
    'share_birthday', v_m.share_birthday, 'reminder', v_m.presence_reminder,
    'week', (select coalesce(jsonb_agg(jsonb_build_object(
                      'day', d.day::date::text,
                      'counted', coalesce(r.counted, false)) order by d.day), '[]'::jsonb)
               from generate_series(v_today - 6, v_today, interval '1 day') as d(day)
               left join public.presence_days r
                 on r.phone = p_phone and r.day = d.day::date));
end;
$$;

create or replace function public.admin_birthday_stats()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_today date := public._cairo_today();
begin
  if not public.is_admin() then
    raise exception 'لا تملك صلاحية تنفيذ هذه العملية';
  end if;
  return jsonb_build_object(
    'enabled', public._setting_int('birthday_enabled', 1) <> 0,
    'members', (select count(*) from public.members m where m.pin_hash is not null),
    'registered', (select count(*) from public.members m where m.birth_month is not null),
    'with_year', (select count(*) from public.members m where m.birth_year is not null),
    'counted_today', (select count(*) from public.presence_days r where r.day = v_today and r.counted),
    'active_7d', (select count(distinct r.phone) from public.presence_days r
                   where r.day > v_today - 7 and r.counted),
    'active_30d', (select count(distinct r.phone) from public.presence_days r
                    where r.day > v_today - 30 and r.counted),
    'sharing', (select count(*) from public.members m where m.share_birthday),
    'reminders', (select count(*) from public.members m where m.presence_reminder),
    'gifts_this_year', (select count(*) from public.birthday_gifts g
                         where g.year = extract(year from v_today)::int),
    'by_month', (select coalesce(jsonb_agg(coalesce(c.n, 0) order by g.m), '[]'::jsonb)
                   from generate_series(1, 12) as g(m)
                   left join (select m.birth_month, count(*) as n from public.members m
                               where m.birth_month is not null group by 1) c on c.birth_month = g.m),
    'top_governorates', coalesce((
      select jsonb_agg(t) from (
        select m.governorate, count(*) as count from public.members m
         where m.birth_month is not null and m.governorate <> ''
         group by 1 order by count(*) desc, 1 limit 10) t), '[]'::jsonb));
end;
$$;

create or replace function public.send_presence_reminders()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_today date := public._cairo_today();
  v_need  integer := least(120, greatest(5, public._setting_int('presence_daily_minutes', 30))) * 60;
  v_n     integer := 0;
  r       record;
begin
  -- Presence rows older than about a year and a month are not needed any more.
  delete from public.presence_days where day < v_today - 400;
  if public._setting_int('birthday_enabled', 1) = 0 then
    return 0;
  end if;
  for r in
    select m.phone, greatest(1, ceil((v_need - coalesce(p.seconds, 0)) / 60.0)::int) as left_min
      from public.members m
      left join public.presence_days p on p.phone = m.phone and p.day = v_today
     where m.presence_reminder and m.birth_month is not null and m.pin_hash is not null
       and not coalesce(p.counted, false)
       and not exists (select 1 from public.user_notifications n
                        where n.phone = m.phone and n.data ->> 'reminder' = 'presence'
                          and n.created_at > now() - interval '20 hours')
  loop
    perform public._notify(r.phone, 'system', 'لسه اليوم ما اتحسبش',
      'فاضل ' || r.left_min || ' دقيقة وإنت فاتح التطبيق علشان يوم حضورك يتحسب.',
      jsonb_build_object('reminder', 'presence', 'route', '/'), true);
    v_n := v_n + 1;
  end loop;
  return v_n;
end;
$$;

create or replace function public.admin_reset_birthday(p_phone text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'لا تملك صلاحية تنفيذ هذه العملية';
  end if;
  update public.members
     set birth_day = null, birth_month = null, birth_year = null, birthday_set_at = null
   where phone = p_phone;
  if not found then
    raise exception 'العضو غير موجود';
  end if;
  return jsonb_build_object('ok', true);
end;
$$;

revoke execute on function public.admin_reset_birthday(text) from public, anon, authenticated;
grant execute on function public.admin_reset_birthday(text) to authenticated;

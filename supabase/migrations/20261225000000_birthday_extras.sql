-- =====================================================================
-- Migration 26: «ميلادي» phase 1 extras (still no prizes promised).
--   1. A gift of points on the member's birthday (once a year; the birthday must have been
--      saved a week before, so nobody can type today's date to get it).
--   2. The last seven days on my_birthday().
--   3. Month ranking of the most committed members of the same governorate.
--   4. Opt-in: friends in my tree see my day and month; an evening reminder.
--   5. admin_birthday_stats(): the numbers that decide whether phase 2 is worth building.
-- Re-runnable; nothing is renamed or removed (HANDOFF §0 rule 6).
-- =====================================================================

alter table public.members add column if not exists share_birthday boolean not null default false;
alter table public.members add column if not exists presence_reminder boolean not null default false;

insert into public.settings (key, value) values
  ('birthday_gift_points', '10'::jsonb),
  ('birthday_gift_min_days', '7'::jsonb)
on conflict (key) do nothing;

create table if not exists public.birthday_gifts (
  phone      text        not null,
  year       integer     not null,
  awarded    integer     not null,
  created_at timestamptz not null default now(),
  primary key (phone, year)
);
alter table public.birthday_gifts enable row level security;
drop policy if exists "birthday_gifts: admin all" on public.birthday_gifts;
create policy "birthday_gifts: admin all" on public.birthday_gifts
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- The next time this day and month come round, today included (29 February falls on 28 February
-- in years without one).
create or replace function public._next_birthday(p_day integer, p_month integer, p_from date)
returns date
language sql
immutable
set search_path = public
as $$
  with y as (select extract(year from p_from)::int as y0),
  cand as (
    select case when p_month = 2 and p_day = 29
                     and not (y.y0 % 4 = 0 and (y.y0 % 100 <> 0 or y.y0 % 400 = 0))
                then make_date(y.y0, 2, 28) else make_date(y.y0, p_month, p_day) end as d0,
           case when p_month = 2 and p_day = 29
                     and not ((y.y0 + 1) % 4 = 0 and ((y.y0 + 1) % 100 <> 0 or (y.y0 + 1) % 400 = 0))
                then make_date(y.y0 + 1, 2, 28) else make_date(y.y0 + 1, p_month, p_day) end as d1
      from y)
  select case when cand.d0 >= p_from then cand.d0 else cand.d1 end from cand;
$$;

-- ---------------------------------------------------------------------
-- 1 + 2. my_birthday(): the same answer as before plus the week, the gift and the choices
-- ---------------------------------------------------------------------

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

-- The gift: today is the birthday, saved at least `birthday_gift_min_days` days ago, once a year.
create or replace function public.claim_birthday_gift(p_phone text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_today date := public._cairo_today();
  v_m     public.members;
  v_pts   integer := greatest(0, public._setting_int('birthday_gift_points', 10));
  v_min   integer := greatest(0, public._setting_int('birthday_gift_min_days', 7));
begin
  perform public._require_me(p_phone);
  select * into v_m from public.members m where m.phone = p_phone for update;
  if v_m.birth_month is null
     or public._next_birthday(v_m.birth_day, v_m.birth_month, v_today) <> v_today then
    return jsonb_build_object('claimed', false, 'reason', 'not_today');
  end if;
  if v_m.birthday_set_at is null or v_m.birthday_set_at > now() - make_interval(days => v_min) then
    return jsonb_build_object('claimed', false, 'reason', 'too_new');
  end if;
  insert into public.birthday_gifts (phone, year, awarded)
  values (p_phone, extract(year from v_today)::int, v_pts)
  on conflict do nothing;
  if not found then
    return jsonb_build_object('claimed', false, 'reason', 'already');
  end if;
  if v_pts > 0 then
    update public.members set points = points + v_pts where phone = p_phone;
  end if;
  return jsonb_build_object('claimed', true, 'awarded', v_pts, 'points', v_m.points + v_pts);
end;
$$;

-- ---------------------------------------------------------------------
-- 3. Most committed members of my governorate this (Cairo) month: first names only
-- ---------------------------------------------------------------------

create or replace function public.presence_leaderboard(p_phone text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_gov   text;
  v_since date := date_trunc('month', public._cairo_today()::timestamp)::date;
begin
  perform public._require_me(p_phone);
  select m.governorate into v_gov from public.members m where m.phone = p_phone;
  if coalesce(v_gov, '') = '' then
    return jsonb_build_object('governorate', '', 'top', '[]'::jsonb, 'me', null);
  end if;
  return (
    with scores as (
      select r.phone, count(*)::int as days
        from public.presence_days r
        join public.members m on m.phone = r.phone
       where r.day >= v_since and r.counted and m.governorate = v_gov
         and (m.banned_until is null or m.banned_until < now())
       group by r.phone
    ), ranked as (
      select s.*, rank() over (order by s.days desc) as pos from scores s
    )
    select jsonb_build_object(
      'governorate', v_gov,
      'top', coalesce((
        select jsonb_agg(jsonb_build_object(
                 'rank', r.pos, 'days', r.days, 'name', split_part(trim(m.name), ' ', 1),
                 'avatar', m.avatar, 'me', r.phone = p_phone) order by r.pos, m.name)
          from ranked r join public.members m on m.phone = r.phone
         where r.pos <= 5), '[]'::jsonb),
      'me', (select jsonb_build_object('rank', r.pos, 'days', r.days) from ranked r where r.phone = p_phone)));
end;
$$;

-- ---------------------------------------------------------------------
-- 4. Choices, and the birthdays of friends who said yes
-- ---------------------------------------------------------------------

create or replace function public.set_birthday_prefs(
  p_phone text, p_share boolean default null, p_reminder boolean default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public._require_me(p_phone);
  update public.members
     set share_birthday = coalesce(p_share, share_birthday),
         presence_reminder = coalesce(p_reminder, presence_reminder)
   where phone = p_phone;
  return jsonb_build_object('ok', true);
end;
$$;

-- Registered members of my tree who chose to show their day and month, within the next 14 days.
create or replace function public.friends_birthdays(p_phone text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_today date := public._cairo_today();
begin
  perform public._require_me(p_phone);
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'name', x.name, 'phone', x.phone, 'day', x.birth_day, 'month', x.birth_month,
             'days_left', x.nb - v_today) order by x.nb, x.name)
      from (select m.name, m.phone, m.birth_day, m.birth_month,
                   public._next_birthday(m.birth_day, m.birth_month, v_today) as nb
              from public.members m
             where m.phone <> p_phone and m.pin_hash is not null
               and m.share_birthday and m.birth_month is not null
               and (m.invited_by like '%(' || p_phone || ')'
                    or m.phone in (select r.new_phone from public.referral_signups r
                                    where r.inviter_phone = p_phone))
             limit 1000) x
     where x.nb - v_today <= 14), '[]'::jsonb);
end;
$$;

-- ---------------------------------------------------------------------
-- 5. The numbers for the admin
-- ---------------------------------------------------------------------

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

-- ---------------------------------------------------------------------
-- Evening reminder (only for members who switched it on)
-- ---------------------------------------------------------------------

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

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    -- 18:00 UTC = 20:00 in Cairo in winter (21:00 in summer).
    perform cron.schedule('fw-presence-reminders', '0 18 * * *', 'select public.send_presence_reminders()');
  end if;
end $$;

revoke execute on function public.claim_birthday_gift(text) from public, anon, authenticated;
grant execute on function public.claim_birthday_gift(text) to anon, authenticated;
revoke execute on function public.presence_leaderboard(text) from public, anon, authenticated;
grant execute on function public.presence_leaderboard(text) to anon, authenticated;
revoke execute on function public.set_birthday_prefs(text, boolean, boolean) from public, anon, authenticated;
grant execute on function public.set_birthday_prefs(text, boolean, boolean) to anon, authenticated;
revoke execute on function public.friends_birthdays(text) from public, anon, authenticated;
grant execute on function public.friends_birthdays(text) to anon, authenticated;
revoke execute on function public.admin_birthday_stats() from public, anon, authenticated;
grant execute on function public.admin_birthday_stats() to authenticated;
revoke execute on function public.send_presence_reminders() from public, anon, authenticated;
revoke execute on function public._next_birthday(integer, integer, date) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- Erasing a member also removes the birthday gifts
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
  delete from public.birthday_gifts     where phone = p_phone;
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

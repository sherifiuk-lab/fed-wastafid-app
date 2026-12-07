-- =====================================================================
-- Migration 30: «ميلادي» more (still no prizes promised).
--   1. Monthly challenge: N counted days in a month (setting, 20) pays points once (setting, 10).
--   2. Streak freeze: one missed day a month does not break the streak.
--   3. Born today: how many members share today's birthday (10 or more only) and a collective
--      «كل سنة وإنتو طيبين» counter instead of messages to strangers.
--   4. Cake badge next to the name on the birthday, only for members who switched it on.
--   5. A short birthday wish; the admin sees the wishes without names.
--   6. A morning greeting notification on the birthday.
-- Re-runnable; old RPC names and arguments untouched (new ones are _v2) (HANDOFF §0 rule 6).
-- =====================================================================

alter table public.members add column if not exists show_birthday_badge boolean not null default false;

insert into public.settings (key, value) values
  ('monthly_challenge_days', '20'::jsonb),
  ('monthly_challenge_points', '10'::jsonb)
on conflict (key) do nothing;

create table if not exists public.challenge_awards (
  phone      text        not null,
  month      date        not null,
  awarded    integer     not null default 0,
  created_at timestamptz not null default now(),
  primary key (phone, month)
);
create table if not exists public.streak_freezes (
  phone text not null,
  month date not null,
  day   date not null,
  primary key (phone, month)
);
create table if not exists public.birthday_cheers (
  day        date        not null,
  phone      text        not null,
  created_at timestamptz not null default now(),
  primary key (day, phone)
);
create table if not exists public.birthday_wishes (
  phone      text        primary key,
  wish       text        not null,
  updated_at timestamptz not null default now()
);

do $$
declare
  t text;
begin
  foreach t in array array['challenge_awards', 'streak_freezes', 'birthday_cheers', 'birthday_wishes'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "%s: admin all" on public.%I', t, t);
    execute format('create policy "%s: admin all" on public.%I for all to authenticated '
                   'using (public.is_admin()) with check (public.is_admin())', t, t);
  end loop;
end $$;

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
    select r.streak into v_prev from public.presence_days r
     where r.phone = p_phone and r.day = v_today - 1 and r.counted;
    if v_prev is null then
      -- One missed day a month does not break the streak (the «freeze»).
      select r.streak into v_prev from public.presence_days r
       where r.phone = p_phone and r.day = v_today - 2 and r.counted;
      if v_prev is not null and not exists (
           select 1 from public.streak_freezes f
            where f.phone = p_phone
              and f.month = date_trunc('month', (v_today - 1)::timestamp)::date) then
        insert into public.streak_freezes (phone, month, day)
        values (p_phone, date_trunc('month', (v_today - 1)::timestamp)::date, v_today - 1)
        on conflict do nothing;
      else
        v_prev := null;
      end if;
    end if;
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
  v_month  date := date_trunc('month', public._cairo_today()::timestamp)::date;
  v_free   boolean;
  v_y      integer := extract(year from public._cairo_today())::int;
  v_feb28  boolean;
  v_born   integer;
begin
  perform public._require_me(p_phone);
  select * into v_m from public.members m where m.phone = p_phone;
  select * into v_row from public.presence_days r where r.phone = p_phone and r.day = v_today;
  if found and v_row.counted then
    v_streak := v_row.streak;
  else
    select r.streak into v_streak from public.presence_days r
     where r.phone = p_phone and r.day = v_today - 1 and r.counted;
    -- Yesterday missed: the streak lives on if this month's freeze is still unused.
    v_free := not exists (select 1 from public.streak_freezes f
                           where f.phone = p_phone
                             and f.month = date_trunc('month', (v_today - 1)::timestamp)::date);
    if v_streak is null and v_free then
      select r.streak into v_streak from public.presence_days r
       where r.phone = p_phone and r.day = v_today - 2 and r.counted;
    end if;
    v_streak := coalesce(v_streak, 0);
  end if;
  if v_m.birth_month is not null then
    v_next := public._next_birthday(v_m.birth_day, v_m.birth_month, v_today);
  end if;
  -- Members born today (29 February counts on 28 February in other years); none under 10 shown.
  v_feb28 := extract(month from v_today) = 2 and extract(day from v_today) = 28
             and not (v_y % 4 = 0 and (v_y % 100 <> 0 or v_y % 400 = 0));
  select count(*) into v_born from public.members m
   where (m.birth_month = extract(month from v_today) and m.birth_day = extract(day from v_today))
      or (v_feb28 and m.birth_month = 2 and m.birth_day = 29);
  return jsonb_build_object(
    'month_days', (select count(*) from public.presence_days r
                    where r.phone = p_phone and r.counted and r.day >= v_month),
    'challenge_target', greatest(1, public._setting_int('monthly_challenge_days', 20)),
    'challenge_done', exists (select 1 from public.challenge_awards c
                               where c.phone = p_phone and c.month = v_month),
    'challenge_months', (select count(*) from public.challenge_awards c where c.phone = p_phone),
    'freeze_available', not exists (select 1 from public.streak_freezes f
                                     where f.phone = p_phone and f.month = v_month),
    'wish', coalesce((select w.wish from public.birthday_wishes w where w.phone = p_phone), ''),
    'show_badge', v_m.show_birthday_badge,
    'born_today', case when v_born >= 10 then v_born end,
    'cheers_today', (select count(*) from public.birthday_cheers c where c.day = v_today),
    'cheered', exists (select 1 from public.birthday_cheers c where c.day = v_today and c.phone = p_phone),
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
                      'counted', coalesce(r.counted, false),
                      'frozen', exists (select 1 from public.streak_freezes f
                                         where f.phone = p_phone and f.day = d.day::date))
                    order by d.day), '[]'::jsonb)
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
    'badges_on', (select count(*) from public.members m where m.show_birthday_badge),
    'challenge_this_month', (select count(*) from public.challenge_awards c
                              where c.month = date_trunc('month', v_today::timestamp)::date),
    'wishes', coalesce((select jsonb_agg(w.wish order by w.updated_at desc)
                          from (select wish, updated_at from public.birthday_wishes
                                 order by updated_at desc limit 30) w), '[]'::jsonb),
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

create or replace function public.draw_participants(
  p_phone text, p_round_id uuid, p_offset integer default 0, p_limit integer default 40)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  perform public._require_me(p_phone);
  return jsonb_build_object(
    'total', (select count(*) from public.draw_entries e where e.round_id = p_round_id),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
               'name', array_to_string((regexp_split_to_array(trim(x.name), '\s+'))[1:2], ' '),
               'avatar', coalesce(x.avatar, ''), 'joined_at', x.joined_at, 'me', x.phone = p_phone,
               'birthday', (coalesce(x.show_birthday_badge, false) and x.birth_month is not null and public._next_birthday(x.birth_day, x.birth_month, public._cairo_today()) = public._cairo_today()))
             order by x.joined_at desc, x.phone desc)
        from (select e.name, e.phone, e.joined_at, m.avatar,
                     m.show_birthday_badge, m.birth_day, m.birth_month
                from public.draw_entries e
                left join public.members m on m.phone = e.phone
               where e.round_id = p_round_id
               order by e.joined_at desc, e.phone desc
               offset greatest(0, p_offset) limit least(60, greatest(1, p_limit))) x), '[]'::jsonb));
end;
$$;

create or replace function public.my_tree(p_phone text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public._require_me(p_phone);
  return coalesce((
    select jsonb_agg(
             jsonb_build_object('name', t.name, 'phone', t.phone,
                                'registered', t.pin_hash is not null,
                                'at', coalesce(t.registered_at, t.created_at),
                                'birthday', (coalesce(t.show_birthday_badge, false) and t.birth_month is not null and public._next_birthday(t.birth_day, t.birth_month, public._cairo_today()) = public._cairo_today()))
             order by (t.pin_hash is not null) desc, coalesce(t.registered_at, t.created_at) desc)
      from (select m.*
              from public.members m
             where m.phone <> p_phone
               and (m.invited_by like '%(' || p_phone || ')'
                    or m.phone in (select r.new_phone from public.referral_signups r
                                    where r.inviter_phone = p_phone))
             limit 1000) t
  ), '[]'::jsonb);
end;
$$;

create or replace function public.presence_leaderboard_v2(p_phone text, p_scope text default 'governorate')
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_gov     text;
  v_country boolean := coalesce(p_scope, '') = 'country';
  v_since   date := date_trunc('month', public._cairo_today()::timestamp)::date;
begin
  perform public._require_me(p_phone);
  select m.governorate into v_gov from public.members m where m.phone = p_phone;
  if not v_country and coalesce(v_gov, '') = '' then
    return jsonb_build_object('scope', 'governorate', 'governorate', '', 'top', '[]'::jsonb, 'me', null);
  end if;
  return (
    with scores as (
      select r.phone,
             count(*) filter (where r.counted)::int as days,
             sum(r.seconds)::bigint as seconds
        from public.presence_days r
        join public.members m on m.phone = r.phone
       where r.day >= v_since
         and m.pin_hash is not null
         and (m.banned_until is null or m.banned_until < now())
         and (v_country or m.governorate = v_gov)
       group by r.phone
      having count(*) filter (where r.counted) > 0
    ), ranked as (
      select s.*, row_number() over (order by s.days desc, s.seconds desc, s.phone) as pos
        from scores s
    )
    select jsonb_build_object(
      'scope', case when v_country then 'country' else 'governorate' end,
      'governorate', case when v_country then '' else v_gov end,
      'top', coalesce((
        select jsonb_agg(jsonb_build_object(
                 'rank', r.pos, 'days', r.days,
                 'name', array_to_string((regexp_split_to_array(trim(m.name), '\s+'))[1:2], ' '),
                 'governorate', coalesce(m.governorate, ''),
                 'avatar', coalesce(m.avatar, ''),
                 'me', r.phone = p_phone,
                 'birthday', (coalesce(m.show_birthday_badge, false) and m.birth_month is not null and public._next_birthday(m.birth_day, m.birth_month, public._cairo_today()) = public._cairo_today())) order by r.pos)
          from ranked r join public.members m on m.phone = r.phone
         where r.pos <= 10), '[]'::jsonb),
      'me', (select jsonb_build_object('rank', r.pos, 'days', r.days) from ranked r where r.phone = p_phone)));
end;
$$;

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
  delete from public.birthday_cheers    where phone = p_phone;
  delete from public.challenge_awards   where phone = p_phone;
  delete from public.streak_freezes     where phone = p_phone;
  delete from public.birthday_wishes    where phone = p_phone;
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

create or replace function public.cheer_birthdays(p_phone text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_today date := public._cairo_today();
begin
  perform public._require_me(p_phone);
  if public._setting_int('birthday_enabled', 1) = 0 then
    raise exception 'ميلادي متوقفة مؤقتًا';
  end if;
  insert into public.birthday_cheers (day, phone) values (v_today, p_phone) on conflict do nothing;
  delete from public.birthday_cheers where day < v_today - 7;
  return jsonb_build_object('ok', true,
    'cheers', (select count(*) from public.birthday_cheers c where c.day = v_today));
end;
$$;

-- Same as set_birthday_prefs() plus the cake badge.
create or replace function public.set_birthday_prefs_v2(
  p_phone text, p_share boolean default null, p_reminder boolean default null,
  p_badge boolean default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public._require_me(p_phone);
  update public.members
     set share_birthday = coalesce(p_share, share_birthday),
         presence_reminder = coalesce(p_reminder, presence_reminder),
         show_birthday_badge = coalesce(p_badge, show_birthday_badge)
   where phone = p_phone;
  return jsonb_build_object('ok', true);
end;
$$;

-- A short wish (80 characters, no phone numbers); empty removes it.
create or replace function public.set_birthday_wish(p_phone text, p_wish text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_wish text := left(regexp_replace(trim(coalesce(p_wish, '')), '\s+', ' ', 'g'), 80);
begin
  perform public._require_me(p_phone);
  if v_wish ~ '[0-9٠-٩]{7,}' then
    raise exception 'اكتب أمنيتك من غير أرقام تليفونات';
  end if;
  if v_wish = '' then
    delete from public.birthday_wishes where phone = p_phone;
  else
    insert into public.birthday_wishes (phone, wish) values (p_phone, v_wish)
    on conflict (phone) do update set wish = excluded.wish, updated_at = now();
  end if;
  return jsonb_build_object('ok', true, 'wish', v_wish);
end;
$$;

-- Morning of the birthday: one greeting a year.
create or replace function public.send_birthday_greetings()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_today date := public._cairo_today();
  v_year  text := extract(year from public._cairo_today())::text;
  v_n     integer := 0;
  r       record;
begin
  if public._setting_int('birthday_enabled', 1) = 0 then
    return 0;
  end if;
  for r in
    select m.phone from public.members m
     where m.birth_month is not null and m.pin_hash is not null
       and public._next_birthday(m.birth_day, m.birth_month, v_today) = v_today
       and not exists (select 1 from public.user_notifications n
                        where n.phone = m.phone and n.data ->> 'greeting' = v_year)
  loop
    perform public._notify(r.phone, 'system', 'كل سنة وإنت طيب 🎂',
      'افتح «ميلادي» وشوف بطاقة ميلادك وشاركها مع حبايبك.',
      jsonb_build_object('greeting', v_year, 'route', '/'), true);
    v_n := v_n + 1;
  end loop;
  return v_n;
end;
$$;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    -- 06:00 UTC = 08:00 in Cairo in winter (09:00 in summer).
    perform cron.schedule('fw-birthday-greetings', '0 6 * * *', 'select public.send_birthday_greetings()');
  end if;
end $$;

revoke execute on function public.cheer_birthdays(text) from public, anon, authenticated;
grant execute on function public.cheer_birthdays(text) to anon, authenticated;
revoke execute on function public.set_birthday_prefs_v2(text, boolean, boolean, boolean) from public, anon, authenticated;
grant execute on function public.set_birthday_prefs_v2(text, boolean, boolean, boolean) to anon, authenticated;
revoke execute on function public.set_birthday_wish(text, text) from public, anon, authenticated;
grant execute on function public.set_birthday_wish(text, text) to anon, authenticated;
revoke execute on function public.send_birthday_greetings() from public, anon, authenticated;

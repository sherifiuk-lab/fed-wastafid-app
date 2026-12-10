-- «مستواك»: member levels from real time in the app and on ads, plus followers.
--
-- 1. activity_days: seconds of real use per member and Cairo day: app_seconds (the app on screen
--    with a touch in the last 2 minutes) and ad_seconds (the part of that time an ad was on screen).
--    The device only reports; activity_ping() decides what counts:
--      * never more than the time that really passed since the last ping (+10 s slack, ≤ 6 min);
--      * a daily cap for each (settings level_app_cap_minutes / level_ad_cap_minutes);
--      * one device per member and one member per device (activity_devices). Moving to a new
--        phone is allowed once a week; the admin can free a member's device at any time.
-- 2. member_levels: the ladder the admin edits (name, emoji, hours in the last 30 days,
--    followers). Level hours = app hours + ad hours, so a minute on an ad counts twice.
-- 3. my_level(): my level, the next one, progress, today and the last 7 days.
-- 4. Admin: admin_levels(), admin_save_level(), admin_delete_level(), admin_level_settings(),
--    admin_reset_level_device().
-- Re-runnable.

create table if not exists public.activity_days (
  phone        text        not null,
  day          date        not null,
  app_seconds  integer     not null default 0 check (app_seconds >= 0),
  ad_seconds   integer     not null default 0 check (ad_seconds >= 0),
  last_ping_at timestamptz,
  primary key (phone, day)
);
create index if not exists activity_days_day_idx on public.activity_days (day);

create table if not exists public.activity_devices (
  phone     text        primary key,
  device_id text        not null unique,
  bound_at  timestamptz not null default now()
);

create table if not exists public.member_levels (
  level         integer     primary key check (level between 1 and 50),
  name          text        not null check (char_length(name) between 2 and 30),
  emoji         text        not null default '⭐' check (char_length(emoji) between 1 and 8),
  min_hours     integer     not null default 0 check (min_hours between 0 and 10000),
  min_followers integer     not null default 0 check (min_followers between 0 and 1000000),
  updated_at    timestamptz not null default now()
);

insert into public.member_levels (level, name, emoji, min_hours, min_followers) values
  (1, 'مبتدئ', '🌱', 0, 0),
  (2, 'نشيط', '⚡', 5, 5),
  (3, 'متفاعل', '🔥', 15, 20),
  (4, 'مميز', '💎', 30, 50),
  (5, 'نجم', '⭐', 50, 100),
  (6, 'أسطورة', '👑', 100, 500)
on conflict (level) do nothing;

do $$
declare
  t text;
begin
  foreach t in array array['activity_days', 'activity_devices', 'member_levels'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "%s: admin all" on public.%I', t, t);
    execute format('create policy "%s: admin all" on public.%I for all to authenticated '
                   'using (public.is_admin()) with check (public.is_admin())', t, t);
  end loop;
end $$;

-- Settings (defaults in code): levels_enabled 1, level_app_cap_minutes 240, level_ad_cap_minutes 120.

-- ---------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------

create or replace function public._level_card(p_level integer)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object('level', l.level, 'name', l.name, 'emoji', l.emoji,
                            'min_hours', l.min_hours, 'min_followers', l.min_followers)
    from public.member_levels l where l.level = p_level;
$$;

-- The highest level whose hours and followers are both reached.
create or replace function public._level_for(p_hours numeric, p_followers bigint)
returns integer
language sql
stable
security definer
set search_path = public
as $$
  select max(l.level) from public.member_levels l
   where l.min_hours <= p_hours and l.min_followers <= p_followers;
$$;

create or replace function public._member_level(p_phone text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_app bigint;
  v_ad bigint;
  v_hours numeric;
  v_followers bigint;
  v_level integer;
begin
  -- The last 30 Cairo days, today included.
  select coalesce(sum(a.app_seconds), 0), coalesce(sum(a.ad_seconds), 0) into v_app, v_ad
    from public.activity_days a
   where a.phone = p_phone and a.day > public._cairo_today() - 30;
  v_hours := round((v_app + v_ad) / 3600.0, 1);
  select count(*) into v_followers from public.member_follows f where f.followee = p_phone;
  v_level := public._level_for(v_hours, v_followers);
  return jsonb_build_object(
    'level', public._level_card(v_level),
    'next', public._level_card((select min(l.level) from public.member_levels l
                                 where l.level > coalesce(v_level, 0))),
    'hours', v_hours,
    'app_hours', round(v_app / 3600.0, 1),
    'ad_hours', round(v_ad / 3600.0, 1),
    'followers', v_followers);
end;
$$;

-- ---------------------------------------------------------------------
-- 1. The device reports seconds; the server decides what counts
-- ---------------------------------------------------------------------
create or replace function public.activity_ping(
  p_phone text, p_device text, p_app integer, p_ad integer)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_today   date := public._cairo_today();
  v_app_cap integer := least(1440, greatest(30, public._setting_int('level_app_cap_minutes', 240))) * 60;
  v_ad_cap  integer;
  v_owner   text;
  v_dev     public.activity_devices;
  v_row     public.activity_days;
  v_elapsed integer;
  v_claim   integer := least(360, greatest(0, coalesce(p_app, 0)));
  v_app     integer;
  v_ad      integer;
  v_before  integer;
  v_after   jsonb;
begin
  perform public._require_me(p_phone);
  if public._setting_int('levels_enabled', 1) = 0 then
    return jsonb_build_object('ok', false, 'reason', 'disabled');
  end if;
  if p_device is null or p_device !~ '^[A-Za-z0-9-]{8,64}$' then
    return jsonb_build_object('ok', false, 'reason', 'device');
  end if;
  v_ad_cap := least(v_app_cap, greatest(10, public._setting_int('level_ad_cap_minutes', 120)) * 60);

  -- One member per device, one device per member (a new phone once a week).
  select d.phone into v_owner from public.activity_devices d where d.device_id = p_device;
  if v_owner is not null and v_owner <> p_phone then
    return jsonb_build_object('ok', false, 'reason', 'device');
  end if;
  select * into v_dev from public.activity_devices d where d.phone = p_phone for update;
  if not found then
    insert into public.activity_devices (phone, device_id) values (p_phone, p_device)
    on conflict do nothing;
    if not exists (select 1 from public.activity_devices d
                    where d.phone = p_phone and d.device_id = p_device) then
      return jsonb_build_object('ok', false, 'reason', 'device');
    end if;
  elsif v_dev.device_id <> p_device then
    if v_dev.bound_at > now() - interval '7 days' then
      return jsonb_build_object('ok', false, 'reason', 'other_device',
                                'until', v_dev.bound_at + interval '7 days');
    end if;
    update public.activity_devices set device_id = p_device, bound_at = now() where phone = p_phone;
  end if;

  select * into v_row from public.activity_days a where a.phone = p_phone and a.day = v_today for update;
  if not found then
    insert into public.activity_days (phone, day) values (p_phone, v_today) on conflict do nothing;
    select * into v_row from public.activity_days a where a.phone = p_phone and a.day = v_today for update;
  end if;

  v_before := coalesce((public._member_level(p_phone) #>> '{level,level}')::integer, 0);

  -- Never more than the time that really passed since the last ping.
  v_elapsed := case when v_row.last_ping_at is null then 360
                    else least(360, greatest(0, extract(epoch from now() - v_row.last_ping_at)::int) + 10) end;
  v_app := least(v_claim, v_elapsed, greatest(0, v_app_cap - v_row.app_seconds));
  -- Ad time is part of the app time.
  v_ad := least(greatest(0, coalesce(p_ad, 0)), v_claim, v_elapsed, greatest(0, v_ad_cap - v_row.ad_seconds));

  update public.activity_days
     set app_seconds = app_seconds + v_app, ad_seconds = ad_seconds + v_ad, last_ping_at = now()
   where phone = p_phone and day = v_today
   returning * into v_row;

  v_after := public._member_level(p_phone);
  if coalesce((v_after #>> '{level,level}')::integer, 0) > v_before and v_before > 0 then
    perform public._notify(p_phone, 'system',
      'مبروك! وصلت لمستوى ' || (v_after #>> '{level,name}') || ' ' || (v_after #>> '{level,emoji}'),
      'كمّل كده، المستوى الجاي مستنيك 💪',
      jsonb_build_object('level_up', true, 'route', '/level'), true);
  end if;

  return jsonb_build_object(
    'ok', true,
    'app', v_row.app_seconds, 'ad', v_row.ad_seconds,
    'app_cap', v_app_cap, 'ad_cap', v_ad_cap,
    'credited', v_app,
    'level_up', coalesce((v_after #>> '{level,level}')::integer, 0) > v_before and v_before > 0)
    || v_after;
end;
$$;

-- ---------------------------------------------------------------------
-- 2. «مستواك»
-- ---------------------------------------------------------------------
create or replace function public.my_level(p_phone text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_today date := public._cairo_today();
  v_app_cap integer := least(1440, greatest(30, public._setting_int('level_app_cap_minutes', 240))) * 60;
  v_row public.activity_days;
  v_dev public.activity_devices;
begin
  perform public._require_me(p_phone);
  select * into v_row from public.activity_days a where a.phone = p_phone and a.day = v_today;
  select * into v_dev from public.activity_devices d where d.phone = p_phone;
  return public._member_level(p_phone) || jsonb_build_object(
    'enabled', public._setting_int('levels_enabled', 1) = 1,
    'today', jsonb_build_object('app', coalesce(v_row.app_seconds, 0), 'ad', coalesce(v_row.ad_seconds, 0)),
    'app_cap', v_app_cap,
    'ad_cap', least(v_app_cap, greatest(10, public._setting_int('level_ad_cap_minutes', 120)) * 60),
    'device_since', v_dev.bound_at,
    'week', (select coalesce(jsonb_agg(jsonb_build_object(
                'day', d::date, 'app', coalesce(a.app_seconds, 0), 'ad', coalesce(a.ad_seconds, 0))
                order by d), '[]'::jsonb)
               from generate_series(v_today - 6, v_today, interval '1 day') d
               left join public.activity_days a on a.phone = p_phone and a.day = d::date),
    'levels', (select coalesce(jsonb_agg(public._level_card(l.level) order by l.level), '[]'::jsonb)
                 from public.member_levels l));
end;
$$;

-- ---------------------------------------------------------------------
-- 3. Admin
-- ---------------------------------------------------------------------
create or replace function public.admin_levels()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_today date := public._cairo_today();
  v_app_cap integer := least(1440, greatest(30, public._setting_int('level_app_cap_minutes', 240))) * 60;
begin
  if not public.is_admin() then
    raise exception 'لا تملك صلاحية تنفيذ هذه العملية';
  end if;
  return jsonb_build_object(
    'settings', jsonb_build_object(
      'enabled', public._setting_int('levels_enabled', 1) = 1,
      'app_cap_minutes', v_app_cap / 60,
      'ad_cap_minutes', least(v_app_cap / 60, greatest(10, public._setting_int('level_ad_cap_minutes', 120)))),
    'levels', (select coalesce(jsonb_agg(public._level_card(l.level) order by l.level), '[]'::jsonb)
                 from public.member_levels l),
    'active_today', (select count(*) from public.activity_days a where a.day = v_today and a.app_seconds > 0),
    'hours_today', (select round(coalesce(sum(a.app_seconds), 0) / 3600.0, 1)
                      from public.activity_days a where a.day = v_today),
    'ad_hours_today', (select round(coalesce(sum(a.ad_seconds), 0) / 3600.0, 1)
                         from public.activity_days a where a.day = v_today),
    'top', (select coalesce(jsonb_agg(x order by (x->>'hours')::numeric desc), '[]'::jsonb) from (
              select jsonb_build_object(
                       'phone', m.phone, 'name', m.name, 'governorate', coalesce(m.governorate, ''),
                       'hours', round((s.app + s.ad) / 3600.0, 1),
                       'app_hours', round(s.app / 3600.0, 1), 'ad_hours', round(s.ad / 3600.0, 1),
                       'capped_days', s.capped, 'days', s.days,
                       'level', public._member_level(m.phone)->'level') as x
                from (select a.phone, sum(a.app_seconds) as app, sum(a.ad_seconds) as ad,
                             count(*) filter (where a.app_seconds >= v_app_cap) as capped,
                             count(*) filter (where a.app_seconds > 0) as days
                        from public.activity_days a
                       where a.day > v_today - 30
                       group by a.phone
                       order by sum(a.app_seconds) + sum(a.ad_seconds) desc
                       limit 30) s
                join public.members m on m.phone = s.phone) t));
end;
$$;

create or replace function public.admin_save_level(
  p_level integer, p_name text, p_emoji text, p_min_hours integer, p_min_followers integer)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'لا تملك صلاحية تنفيذ هذه العملية';
  end if;
  if p_level is null or p_level < 1 or p_level > 50 then
    raise exception 'رقم المستوى من 1 لـ 50' using errcode = '22023';
  end if;
  if char_length(trim(coalesce(p_name, ''))) not between 2 and 30 then
    raise exception 'اسم المستوى من 2 لـ 30 حرف' using errcode = '22023';
  end if;
  if coalesce(p_min_hours, -1) not between 0 and 10000 or coalesce(p_min_followers, -1) not between 0 and 1000000 then
    raise exception 'الساعات أو المتابعين مش صح' using errcode = '22023';
  end if;
  insert into public.member_levels (level, name, emoji, min_hours, min_followers, updated_at)
  values (p_level, trim(p_name), coalesce(nullif(trim(p_emoji), ''), '⭐'),
          case when p_level = 1 then 0 else p_min_hours end,
          case when p_level = 1 then 0 else p_min_followers end, now())
  on conflict (level) do update
    set name = excluded.name, emoji = excluded.emoji, min_hours = excluded.min_hours,
        min_followers = excluded.min_followers, updated_at = now();
end;
$$;

create or replace function public.admin_delete_level(p_level integer)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'لا تملك صلاحية تنفيذ هذه العملية';
  end if;
  if p_level = 1 then
    raise exception 'المستوى الأول لازم يفضل' using errcode = '22023';
  end if;
  delete from public.member_levels where level = p_level;
end;
$$;

create or replace function public.admin_level_settings(
  p_enabled boolean, p_app_cap_minutes integer, p_ad_cap_minutes integer)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'لا تملك صلاحية تنفيذ هذه العملية';
  end if;
  if coalesce(p_app_cap_minutes, 0) not between 30 and 1440 then
    raise exception 'حد التطبيق في اليوم من 30 لـ 1440 دقيقة' using errcode = '22023';
  end if;
  if coalesce(p_ad_cap_minutes, 0) not between 10 and p_app_cap_minutes then
    raise exception 'حد الإعلانات من 10 دقايق لحد التطبيق' using errcode = '22023';
  end if;
  insert into public.settings (key, value) values
    ('levels_enabled', to_jsonb(case when coalesce(p_enabled, true) then 1 else 0 end)),
    ('level_app_cap_minutes', to_jsonb(p_app_cap_minutes)),
    ('level_ad_cap_minutes', to_jsonb(p_ad_cap_minutes))
  on conflict (key) do update set value = excluded.value;
end;
$$;

create or replace function public.admin_reset_level_device(p_phone text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'لا تملك صلاحية تنفيذ هذه العملية';
  end if;
  delete from public.activity_devices where phone = p_phone;
end;
$$;

-- ---------------------------------------------------------------------
-- 4. Erasing a member also removes their time and device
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
  delete from public.activity_days      where phone = p_phone;
  delete from public.activity_devices   where phone = p_phone;
  delete from public.birthday_gifts     where phone = p_phone;
  delete from public.birthday_cheers    where phone = p_phone;
  delete from public.challenge_awards   where phone = p_phone;
  delete from public.streak_freezes     where phone = p_phone;
  delete from public.birthday_wishes    where phone = p_phone;
  delete from public.points_ledger      where phone = p_phone;
  delete from public.member_follows     where follower = p_phone or followee = p_phone;
  delete from public.member_blocks      where blocker = p_phone or blocked = p_phone;
  delete from public.follow_notices     where follower = p_phone or followee = p_phone;
  delete from public.member_notification_prefs where phone = p_phone;
  delete from public.followback_reminders where phone = p_phone;
  delete from public.post_reports       where reporter = p_phone;
  delete from public.comment_likes      where phone = p_phone;
  delete from public.post_comments      where author = p_phone;
  delete from public.post_reads         where phone = p_phone;
  delete from public.post_reactions     where phone = p_phone;
  delete from public.posts              where author = p_phone;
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

-- ---------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------
revoke execute on function public._level_card(integer) from public, anon, authenticated;
revoke execute on function public._level_for(numeric, bigint) from public, anon, authenticated;
revoke execute on function public._member_level(text) from public, anon, authenticated;
do $$
declare
  f text;
begin
  foreach f in array array['activity_ping(text, text, integer, integer)', 'my_level(text)'] loop
    execute format('revoke execute on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to anon, authenticated', f);
  end loop;
  foreach f in array array['admin_levels()', 'admin_save_level(integer, text, text, integer, integer)',
                           'admin_delete_level(integer)', 'admin_level_settings(boolean, integer, integer)',
                           'admin_reset_level_device(text)'] loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

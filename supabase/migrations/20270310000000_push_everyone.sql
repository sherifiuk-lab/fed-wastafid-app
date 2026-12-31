-- «رجوع الأعضاء», part two: notifications that reach everyone, and fewer of them. Re-runnable.
--
-- What rings the phone, decided for every notification by _push_class():
--   always: what the member must know (a win, a draw starting, money, the admin's own messages);
--   now:    a reply, a draw's result, a followed host going live: at most push_daily_max a day;
--   digest: followers, likes, points, ads, the question of the day: in the bell at once, and on
--           the phone only inside the day's one message;
--   none:   the member's own doing.
-- Quiet from 11 pm to 8 am for everyone who has not chosen (push_quiet_default).
-- send_daily_push(), hourly: at push_digest_hour (Cairo), to members with a device who have not
--   opened the app today: the day's message for two days, one after three days away, one after
--   ten, then silence until they come back.
-- push_opened(): a tap on the phone's notification, counted for the admin.
-- web_push_key(): the public half of the browsers' sending key; null until the admin makes one
--   («الإدارة» ← «رجوع الأعضاء»). The secret half is only in the push-dispatch function's secrets.
-- A browser's subscription is kept in push_tokens as its JSON: «web», or «ios» for an iPhone.

insert into public.settings (key, value) values
  ('push_digest_on', '1'::jsonb), ('push_away_on', '1'::jsonb), ('push_digest_hour', '19'::jsonb),
  ('push_daily_max', '3'::jsonb), ('push_quiet_default', '1'::jsonb)
on conflict (key) do nothing;

alter table public.user_notifications add column if not exists opened_at timestamptz;
-- Counts towards push_daily_max.
alter table public.user_notifications add column if not exists counted boolean not null default false;
create index if not exists user_notifications_counted_idx
  on public.user_notifications (phone, created_at desc) where counted;

create table if not exists public.daily_pushes (
  phone text not null references public.members (phone) on delete cascade on update cascade,
  day   date not null,
  kind  text not null check (kind in ('digest', 'away')),
  primary key (phone, day)
);
alter table public.daily_pushes enable row level security;
revoke all on public.daily_pushes from public, anon, authenticated;

create or replace function public._push_class(p_kind text, p_data jsonb)
returns text language sql immutable set search_path = public as $$
  select case
    when p_kind in ('draw_countdown', 'draw_win') then 'always'
    when p_kind = 'draw_join' then 'none'
    when p_kind in ('points', 'ad_new') then 'digest'
    when p_kind in ('draw_result', 'draw_refund') then 'now'
    when p_data ? 'live_plan' then 'always'
    when p_data ?| array['digest', 'comment', 'live', 'reminder', 'greeting'] then 'now'
    when p_data ?| array['reactions', 'follow', 'followback', 'question', 'offer'] then 'digest'
    else 'always'
  end;
$$;

create or replace function public._push_policy()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.push := public._push_class(new.kind, coalesce(new.data, '{}'::jsonb)) in ('always', 'now');
  return new;
end;
$$;

-- As it was (20270301000000), and: «البث المباشر» can be turned off by itself, nights are quiet
-- unless the member chose otherwise, and a draw's countdown is not told the morning after.
create or replace function public._notification_prefs()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_p   public.member_notification_prefs;
  v_now timestamp := now() at time zone 'Africa/Cairo';
  v_min int;
  v_end timestamptz;
begin
  if not new.push then
    return new;
  end if;
  -- «فكّرني»: the member asked for this one, at this time.
  if new.data ? 'live_plan' then
    return new;
  end if;
  select * into v_p from public.member_notification_prefs p where p.phone = new.phone;
  if not found then
    v_p.muted := '{}';
    v_p.quiet_on := public._setting_int('push_quiet_default', 1) = 1;
    v_p.quiet_from := 1380;
    v_p.quiet_to := 480;
  end if;
  if public._notif_category(new.kind, new.data) = any (v_p.muted)
     or (new.data ? 'live' and 'live' = any (v_p.muted)) then
    new.push := false;
    return new;
  end if;
  if v_p.quiet_on and v_p.quiet_from <> v_p.quiet_to then
    v_min := extract(hour from v_now)::int * 60 + extract(minute from v_now)::int;
    if (v_p.quiet_from < v_p.quiet_to and v_min >= v_p.quiet_from and v_min < v_p.quiet_to)
       or (v_p.quiet_from > v_p.quiet_to and (v_min >= v_p.quiet_from or v_min < v_p.quiet_to)) then
      -- «بدأ بث مباشر» means nothing in the morning: it stays in the list only.
      if new.data ? 'live' or new.kind = 'draw_countdown' then
        new.push := false;
        return new;
      end if;
      v_end := ((v_now::date + case when v_min < v_p.quiet_to then 0 else 1 end)
                + make_interval(mins => v_p.quiet_to)) at time zone 'Africa/Cairo';
      new.push_at := greatest(coalesce(new.push_at, v_end), v_end);
    end if;
  end if;
  return new;
end;
$$;

create or replace function public._counted_today(p_phone text)
returns integer language sql stable security definer set search_path = public as $$
  select count(*)::integer from public.user_notifications n
   where n.phone = p_phone and n.counted and n.created_at >= public._cairo_day_start();
$$;

-- After the member's own choices (triggers run by name): the day's limit. 0: no limit.
create or replace function public._push_cap()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_max integer := public._setting_int('push_daily_max', 3);
begin
  if new.push and public._push_class(new.kind, coalesce(new.data, '{}'::jsonb)) = 'now' then
    new.push := v_max = 0 or public._counted_today(new.phone) < v_max;
    new.counted := new.push;
  end if;
  return new;
end;
$$;
drop trigger if exists user_notifications_zz_cap on public.user_notifications;
create trigger user_notifications_zz_cap
  before insert on public.user_notifications
  for each row execute function public._push_cap();

create or replace function public.set_notification_prefs(
  p_phone text, p_muted text[], p_quiet_on boolean, p_quiet_from integer, p_quiet_to integer)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public._require_me(p_phone);
  if p_quiet_from is null or p_quiet_to is null
     or p_quiet_from not between 0 and 1439 or p_quiet_to not between 0 and 1439 then
    raise exception 'الوقت مش صحيح';
  end if;
  insert into public.member_notification_prefs as p (phone, muted, quiet_on, quiet_from, quiet_to, updated_at)
  values (p_phone,
          coalesce((select array_agg(distinct x) from unnest(coalesce(p_muted, '{}')) x
                     where x in ('follows', 'posts', 'draws', 'points', 'offers', 'birthday', 'live', 'digest')), '{}'),
          coalesce(p_quiet_on, false), p_quiet_from, p_quiet_to, now())
  on conflict (phone) do update
     set muted = excluded.muted, quiet_on = excluded.quiet_on, quiet_from = excluded.quiet_from,
         quiet_to = excluded.quiet_to, updated_at = now();
  return public.my_notification_prefs(p_phone);
end;
$$;

create or replace function public.my_notification_prefs(p_phone text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_p public.member_notification_prefs;
begin
  perform public._require_me(p_phone);
  select * into v_p from public.member_notification_prefs p where p.phone = p_phone;
  return jsonb_build_object(
    'muted', to_jsonb(coalesce(v_p.muted, '{}'::text[])),
    'quiet_on', coalesce(v_p.quiet_on, public._setting_int('push_quiet_default', 1) = 1),
    'quiet_from', coalesce(v_p.quiet_from, 1380),
    'quiet_to', coalesce(v_p.quiet_to, 480),
    'digest_hour', public._setting_int('push_digest_hour', 19));
end;
$$;

-- The bell, as it was; the day's message only repeats what is there, so it is not listed.
create or replace function public.my_notifications(p_phone text, p_limit integer default 50)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  perform public._require_me(p_phone);
  return jsonb_build_object(
    'unread', (select count(*) from public.user_notifications n where n.phone = p_phone and n.read_at is null),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', n.id, 'kind', n.kind, 'title', n.title, 'body', n.body, 'data', n.data,
               'created_at', n.created_at, 'read', n.read_at is not null,
               'category', public._notif_category(n.kind, n.data),
               'actor', case when n.data ? 'follow' then
                          (select public._member_card(p_phone, m.phone) from public.members m
                            where m.id::text = n.data ->> 'follow' and m.pin_hash is not null) end)
             order by n.created_at desc)
        from (select * from public.user_notifications u
               where u.phone = p_phone and not (coalesce(u.data, '{}'::jsonb) ? 'digest')
               order by u.created_at desc
               limit least(greatest(1, coalesce(p_limit, 50)), 200)) n), '[]'::jsonb));
end;
$$;

-- The day's message -------------------------------------------------------------------------------

-- «متابع جديد», «متابعين جداد», «5 متابعين جداد», «12 متابع جديد».
create or replace function public._ar_count(n bigint, p_one text, p_two text, p_few text, p_many text)
returns text language sql immutable set search_path = public as $$
  select case when n = 1 then p_one when n = 2 then p_two
              when n between 3 and 10 then n || ' ' || p_few else n || ' ' || p_many end;
$$;

-- What happened to this member since then, in one line; '' when nothing did.
create or replace function public._missed(p_phone text, p_since timestamptz)
returns text language plpgsql stable security definer set search_path = public as $$
declare
  v_muted   text[] := coalesce((select p.muted from public.member_notification_prefs p where p.phone = p_phone), '{}');
  v_follows bigint;
  v_replies bigint;
  v_likes   bigint;
  v_ads     bigint;
  v_points  bigint;
  v_posts   bigint;
  v_parts   text[] := '{}';
begin
  select count(*) filter (where n.data ? 'follow'), count(*) filter (where n.data ? 'comment'),
         count(*) filter (where n.data ? 'reactions'), count(*) filter (where n.kind = 'ad_new')
    into v_follows, v_replies, v_likes, v_ads
    from public.user_notifications n
   where n.phone = p_phone and n.created_at >= p_since and n.read_at is null;
  select coalesce(sum(l.delta), 0) into v_points from public.points_ledger l
   where l.phone = p_phone and l.created_at >= p_since and l.delta > 0 and l.reason in ('link_open', 'referral');
  if v_replies > 0 and not 'posts' = any (v_muted) then
    v_parts := v_parts || public._ar_count(v_replies, 'رد جديد', 'ردين', 'ردود', 'رد');
  end if;
  if v_follows > 0 and not 'follows' = any (v_muted) then
    v_parts := v_parts || public._ar_count(v_follows, 'متابع جديد', 'اتنين تابعوك', 'متابعين جداد', 'متابع جديد');
  end if;
  if v_likes > 0 and not 'posts' = any (v_muted) then
    v_parts := v_parts || 'إعجابات على خواطرك'::text;
  end if;
  if v_points > 0 and not 'points' = any (v_muted) then
    v_parts := v_parts || public._ar_count(v_points, 'نقطة كسبتها', 'نقطتين كسبتهم', 'نقط كسبتها', 'نقطة كسبتها');
  end if;
  if v_ads > 0 and not 'offers' = any (v_muted) then
    v_parts := v_parts || public._ar_count(v_ads, 'إعلان جديد', 'إعلانين جداد', 'إعلانات جديدة', 'إعلان جديد');
  end if;
  if v_parts = '{}' then
    select count(*) into v_posts from public.posts p
     where p.visibility = 'public' and p.hidden_at is null and p.author <> p_phone and p.created_at >= p_since;
    if v_posts > 0 then
      v_parts := v_parts || public._ar_count(v_posts, 'خاطرة جديدة', 'خاطرتين جداد', 'خواطر جديدة', 'خاطرة جديدة');
    end if;
  end if;
  return array_to_string(v_parts[1:3], '، ');
end;
$$;

-- p_now: another hour for the tests.
create or replace function public.send_daily_push(p_now timestamptz default now())
returns integer language plpgsql volatile security definer set search_path = public as $$
declare
  v_local   timestamp := p_now at time zone 'Africa/Cairo';
  v_today   date := (p_now at time zone 'Africa/Cairo')::date;
  v_max     integer := public._setting_int('push_daily_max', 3);
  v_digest  boolean := public._setting_int('push_digest_on', 1) = 1;
  v_away    boolean := public._setting_int('push_away_on', 1) = 1;
  v_journey boolean := public._setting_int('journey_on', 1) = 1;
  v_jdays   integer := greatest(7, public._setting_int('journey_days', 10));
  r         record;
  v_kind    text;
  v_title   text;
  v_body    text;
  n         integer := 0;
begin
  if extract(hour from v_local)::integer <> public._setting_int('push_digest_hour', 19)
     or not (v_digest or v_away) then
    return 0;
  end if;
  for r in
    select m.phone, split_part(trim(m.name), ' ', 1) as first, c.last, v_today - c.last as gap, c.streak,
           (select count(*) from public.daily_pushes d
             where d.phone = m.phone and d.kind = 'away' and d.day > c.last) as aways,
           (select max(d.day) from public.daily_pushes d
             where d.phone = m.phone and d.kind = 'away') as away_day,
           v_journey and exists (select 1 from public.journeys j
             where j.phone = m.phone and j.finished_at is null and v_today < j.started_on + v_jdays) as journey
      from public.members m
      join lateral (select x.day as last, x.streak from public.daily_checkins x
                     where x.phone = m.phone order by x.day desc limit 1) c on true
     where m.pin_hash is not null
       and exists (select 1 from public.push_tokens t where t.phone = m.phone)
       and (m.banned_until is null or m.banned_until <= p_now)
       and not exists (select 1 from public.member_notification_prefs p
                        where p.phone = m.phone and 'digest' = any (p.muted))
       and c.last < v_today
  loop
    v_kind := case when r.gap <= 2 then case when v_digest then 'digest' end
                   when v_away and (r.aways = 0 or (r.aways = 1 and r.gap >= 10 and v_today - r.away_day >= 7)) then 'away' end;
    if v_kind is null or (v_max > 0 and public._counted_today(r.phone) >= v_max) then
      continue;
    end if;
    v_body := public._missed(r.phone, (r.last + 1)::timestamp at time zone 'Africa/Cairo');
    if v_kind = 'away' then
      v_title := 'وحشتنا يا ' || r.first;
    elsif r.journey then
      v_title := 'شجرتك مستنياك يا ' || r.first;
    elsif r.gap = 1 and r.streak >= 2 then
      v_title := 'حافظ على ' || public._ar_count(r.streak, 'يومك', 'يومين', 'أيام', 'يوم') || ' ورا بعض';
    else
      v_title := 'فاتك النهارده يا ' || r.first;
    end if;
    if v_body = '' then
      -- Nothing to tell: only a tree or a streak is worth a message.
      if v_kind = 'digest' and not r.journey and not (r.gap = 1 and r.streak >= 2) then
        continue;
      end if;
      v_body := 'مهمة صغيرة مستنياك في الرئيسية.';
    end if;
    insert into public.daily_pushes (phone, day, kind) values (r.phone, v_today, v_kind) on conflict do nothing;
    if not found then
      continue;
    end if;
    -- Read from the start: it is not one more thing in the bell.
    insert into public.user_notifications (phone, kind, title, body, data, push_at, read_at)
    values (r.phone, 'system', v_title, v_body, jsonb_build_object('digest', v_kind, 'route', '/'),
            now() + random() * interval '5 minutes', now());
    n := n + 1;
  end loop;
  delete from public.daily_pushes where day < v_today - 60;
  return n;
end;
$$;

create or replace function public.push_opened(p_phone text, p_id uuid)
returns void language plpgsql volatile security definer set search_path = public as $$
begin
  perform public._require_me(p_phone);
  update public.user_notifications
     set opened_at = coalesce(opened_at, now()), read_at = coalesce(read_at, now())
   where id = p_id and phone = p_phone;
end;
$$;

create or replace function public.web_push_key()
returns text language sql stable security definer set search_path = public as $$
  select s.value #>> '{}' from public.settings s
   where s.key = 'web_push_key' and (s.value #>> '{}') ~ '^[A-Za-z0-9_-]{87}$';
$$;

create or replace function public.admin_push_stats()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then
    raise exception 'لا تملك صلاحية تنفيذ هذه العملية';
  end if;
  return jsonb_build_object(
    'android', (select count(distinct t.phone) from public.push_tokens t where t.platform = 'android'),
    'web', (select count(distinct t.phone) from public.push_tokens t where t.platform = 'web'),
    'ios', (select count(distinct t.phone) from public.push_tokens t where t.platform = 'ios'),
    'key', public.web_push_key() is not null,
    'week', (select jsonb_build_object(
               'digest', count(*) filter (where n.data ->> 'digest' = 'digest'),
               'digest_opened', count(n.opened_at) filter (where n.data ->> 'digest' = 'digest'),
               'away', count(*) filter (where n.data ->> 'digest' = 'away'),
               'away_opened', count(n.opened_at) filter (where n.data ->> 'digest' = 'away'))
               from public.user_notifications n
              where n.data ? 'digest' and n.pushed_at > now() - interval '7 days'));
end;
$$;

revoke all on function public._push_class(text, jsonb), public._push_policy(), public._notification_prefs(),
  public._push_cap(), public._counted_today(text), public._ar_count(bigint, text, text, text, text),
  public._missed(text, timestamptz), public.send_daily_push(timestamptz), public.push_opened(text, uuid),
  public.web_push_key(), public.admin_push_stats() from public, anon, authenticated;
grant execute on function public.push_opened(text, uuid), public.web_push_key() to anon, authenticated;
grant execute on function public.admin_push_stats() to authenticated;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('fw-daily-push', '2 * * * *', 'select public.send_daily_push()');
  end if;
end $$;
notify pgrst, 'reload schema';

-- «رجوع الأعضاء», part one: the first-week journey and the day's small thing to do. Re-runnable.
--
-- my_day(): what the line on «الرئيسية» shows today.
--   * A new member, or one who comes back after a gap, once: a journey of six small tasks and a
--     gift. One fruit a day at most, so the gift needs seven days of coming (of journey_days, 10).
--   * Everyone else: this week's tree (the days-in-a-row streak, which pays as it did) and one
--     useful suggestion.
-- journey_gift(): the gift is the streak bonus itself (settings.streak_bonus), never paid twice:
--   not when the seventh day in a row already paid it during the journey, and once it is paid the
--   streak goes on from a full week, so the next bonus is seven days away.
-- Who finished wears 🌳 when they have no follower badge.
-- Settings: journey_on, daily_tip_on (1/0), journey_days, and how many of each task (0: left out).

insert into public.settings (key, value) values
  ('journey_on', '1'::jsonb), ('daily_tip_on', '1'::jsonb), ('journey_days', '10'::jsonb),
  ('journey_follow', '5'::jsonb), ('journey_post', '1'::jsonb), ('journey_comment', '3'::jsonb),
  ('journey_story', '1'::jsonb), ('journey_draw', '1'::jsonb), ('journey_invite', '1'::jsonb)
on conflict (key) do nothing;

create table if not exists public.journeys (
  phone       text primary key references public.members (phone) on delete cascade on update cascade,
  started_on  date not null,
  -- Kept once seen: a status goes after a day, and a post may be deleted.
  done        text[] not null default '{}',
  finished_at timestamptz,
  gift        integer not null default 0
);
alter table public.journeys enable row level security;
revoke all on public.journeys from public, anon, authenticated;

-- The tasks in their order, how many of each, and how many this member did.
create or replace function public._journey_steps(p_phone text)
returns table (ord integer, key text, need integer, n integer)
language sql stable security definer set search_path = public as $$
  select s.ord, s.key, s.need,
         least(s.need, case s.key
           when 'follow' then (select count(*) from public.member_follows f where f.follower = p_phone)
           when 'post' then (select count(*) from public.posts p where p.author = p_phone)
           when 'comment' then (select count(distinct c.post_id) from public.post_comments c
                                  join public.posts p on p.id = c.post_id
                                 where c.author = p_phone and p.author <> p_phone)
           when 'story' then (select count(*) from public.stories x where x.author = p_phone)
           when 'draw' then (select count(*) from public.draw_entries e where e.phone = p_phone)
           else (select count(*) from public.referral_signups r where r.inviter_phone = p_phone)
              + (select coalesce(sum(a.added), 0) from public.contact_awards a where a.sender_phone = p_phone)
         end)::integer
    from (values (1, 'follow', public._setting_int('journey_follow', 5)),
                 (2, 'post', public._setting_int('journey_post', 1)),
                 (3, 'comment', public._setting_int('journey_comment', 3)),
                 (4, 'story', public._setting_int('journey_story', 1)),
                 (5, 'draw', public._setting_int('journey_draw', 1)),
                 (6, 'invite', public._setting_int('journey_invite', 1))) as s(ord, key, need)
   where s.need > 0;
$$;

-- The journey as it stands, saving the tasks done since last time. Null: none, over or finished.
create or replace function public._journey_state(p_phone text)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare
  v_j      public.journeys;
  v_today  date := public._cairo_today();
  v_days   integer := greatest(7, public._setting_int('journey_days', 10));
  v_steps  jsonb;
  v_done   text[];
  v_all    integer;
  v_n      integer;
  v_visits integer;
  v_paid   boolean;
  v_next   text;
begin
  select * into v_j from public.journeys j where j.phone = p_phone for update;
  if v_j.phone is null or v_j.finished_at is not null or v_today >= v_j.started_on + v_days then
    return null;
  end if;
  select coalesce(array_agg(s.key order by s.ord) filter (where s.n >= s.need or s.key = any (v_j.done)), '{}'),
         count(*),
         jsonb_agg(jsonb_build_object('key', s.key, 'need', s.need,
                     'n', case when s.key = any (v_j.done) then s.need else s.n end,
                     'done', s.n >= s.need or s.key = any (v_j.done)) order by s.ord),
         (array_agg(s.key order by s.ord) filter (where s.n < s.need and not s.key = any (v_j.done)))[1]
    into v_done, v_all, v_steps, v_next
    from public._journey_steps(p_phone) s;
  if v_all = 0 then
    return null;
  end if;
  if not v_done <@ v_j.done then
    update public.journeys j
       set done = array(select distinct unnest(j.done || v_done))
     where j.phone = p_phone;
  end if;
  v_n := cardinality(v_done);
  select count(*), coalesce(bool_or(c.streak % 7 = 0), false) into v_visits, v_paid
    from public.daily_checkins c where c.phone = p_phone and c.day >= v_j.started_on;
  return jsonb_build_object(
    'mode', 'journey', 'total', v_all + 1, 'fruits', least(v_n, v_visits), 'steps', v_steps,
    -- Today's fruit is still to be earned.
    'today', case when v_n < v_visits then v_next end,
    'gift_ready', v_n = v_all and v_visits > v_all,
    'gift', case when v_paid then 0 else public._setting_int('streak_bonus', 5) end,
    'days_left', v_j.started_on + v_days - v_today);
end;
$$;

-- One useful thing for a member who comes every day; a different kind each day when there is one.
create or replace function public._day_tip(p_phone text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_start  timestamptz := public._cairo_day_start();
  v_turn   integer := (public._cairo_today() - date '2026-01-01') % 3;
  v_points integer;
  v_kind   text;
  v_tip    jsonb;
begin
  select m.points into v_points from public.members m where m.phone = p_phone;
  foreach v_kind in array (array['reply', 'draw', 'story', 'reply', 'draw'])[v_turn + 1 : v_turn + 3] loop
    if v_kind = 'reply' then
      if exists (select 1 from public.post_comments c join public.posts p on p.id = c.post_id
                  where c.author = p_phone and c.created_at >= v_start and p.author <> p_phone) then
        return jsonb_build_object('kind', 'reply', 'done', true);
      end if;
      select jsonb_build_object('kind', 'reply', 'done', false, 'id', x.id, 'name', split_part(trim(m.name), ' ', 1))
        into v_tip
        from (select p.* from public.posts p
               where p.visibility = 'public' and p.hidden_at is null and p.author <> p_phone
                 and p.created_at > now() - interval '3 days'
                 and not exists (select 1 from public.post_comments c where c.post_id = p.id)
               order by p.created_at desc limit 40) x
        join public.members m on m.phone = x.author
       where public._post_visible(p_phone, x.*::public.posts)
       order by exists (select 1 from public.member_follows f where f.follower = p_phone and f.followee = x.author) desc,
                x.created_at desc
       limit 1;
    elsif v_kind = 'draw' then
      if exists (select 1 from public.draw_entries e where e.phone = p_phone and e.joined_at >= v_start) then
        return jsonb_build_object('kind', 'draw', 'done', true);
      end if;
      select jsonb_build_object('kind', 'draw', 'done', false, 'name', r.reward_title,
                                'short', greatest(0, r.points - v_points))
        into v_tip
        from public.draw_rounds r
       where r.status = 'open' and r.points <= v_points + 50
         and not exists (select 1 from public.draw_entries e where e.round_id = r.id and e.phone = p_phone)
       order by (r.points > v_points) desc, r.points - v_points desc, r.created_at desc
       limit 1;
    else
      v_tip := jsonb_build_object('kind', 'story', 'done',
        exists (select 1 from public.stories s where s.author = p_phone and s.created_at >= v_start));
    end if;
    if v_tip is not null then
      return v_tip;
    end if;
  end loop;
  return null;
end;
$$;

create or replace function public.my_day(p_phone text)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare
  v_today  date := public._cairo_today();
  v_state  jsonb;
  v_streak integer;
begin
  perform public._require_me(p_phone);
  if public._setting_int('journey_on', 1) = 1 then
    -- New here (a week), or hardly seen in the last month.
    insert into public.journeys (phone, started_on)
    select m.phone, v_today from public.members m
     where m.phone = p_phone
       and not exists (select 1 from public.journeys j where j.phone = p_phone)
       and (m.registered_at > now() - interval '7 days'
            or (select count(*) from public.daily_checkins c where c.phone = p_phone) <= 3
            or not exists (select 1 from public.daily_checkins c
                            where c.phone = p_phone and c.day between v_today - 7 and v_today - 1))
    on conflict do nothing;
    v_state := public._journey_state(p_phone);
    if v_state is not null then
      return v_state;
    end if;
  end if;
  if public._setting_int('daily_tip_on', 1) <> 1 then
    return jsonb_build_object('mode', 'off');
  end if;
  select c.streak into v_streak from public.daily_checkins c where c.phone = p_phone and c.day = v_today;
  if v_streak is null then
    return jsonb_build_object('mode', 'off');
  end if;
  return jsonb_build_object('mode', 'week', 'total', 7, 'fruits', (v_streak - 1) % 7 + 1,
    'gift', public._setting_int('streak_bonus', 5), 'tip', public._day_tip(p_phone));
end;
$$;

create or replace function public.journey_gift(p_phone text)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare
  v_state  jsonb;
  v_gift   integer;
  v_before integer;
  v_after  integer;
begin
  perform public._require_me(p_phone);
  v_state := public._journey_state(p_phone); -- Holds the row: two taps are one gift.
  if v_state is null or not (v_state ->> 'gift_ready')::boolean then
    raise exception 'الهدية لسه ماجهزتش';
  end if;
  v_gift := greatest(0, (v_state ->> 'gift')::integer);
  select m.points into v_before from public.members m where m.phone = p_phone for update;
  if v_gift > 0 then
    -- The same money as the streak's, so it counts (and is turned off) as the streak's.
    perform set_config('fw.points_reason', 'checkin', true);
    update public.members set points = points + v_gift where phone = p_phone;
    perform set_config('fw.points_reason', '', true);
    update public.daily_checkins c set streak = ((c.streak + 6) / 7) * 7
     where c.phone = p_phone
       and c.day = (select max(x.day) from public.daily_checkins x where x.phone = p_phone);
  end if;
  select m.points into v_after from public.members m where m.phone = p_phone;
  update public.journeys set finished_at = now(), gift = v_after - v_before where phone = p_phone;
  return jsonb_build_object('awarded', v_after - v_before);
end;
$$;

-- 🌳 for who finished, when the followers give no badge. The rest as it was (20270123000000).
create or replace function public._follow_badge(p_phone text)
 returns text
 language plpgsql
 stable security definer
 set search_path to 'public'
as $function$
declare
  v_gov  text;
  v_n    bigint;
  v_star boolean;
begin
  select m.governorate, (select count(*) from public.member_follows f where f.followee = m.phone)
    into v_gov, v_n
    from public.members m where m.phone = p_phone;
  if exists (select 1 from public.follow_stars s where s.month = public._last_month_start()) then
    v_star := exists (select 1 from public.follow_stars s
                       where s.phone = p_phone and s.governorate = v_gov and s.followers >= 5);
  else
    -- Live fallback (stars not refreshed yet this month): last month's most new followers
    -- in my governorate (at least 5), as before.
    v_star := coalesce(v_gov, '') <> '' and exists (
      select 1 from (
        select f.followee, count(*) as c
          from public.member_follows f
          join public.members x on x.phone = f.followee
         where x.governorate = v_gov
           and f.created_at >= (date_trunc('month', now() at time zone 'Africa/Cairo') - interval '1 month') at time zone 'Africa/Cairo'
           and f.created_at < date_trunc('month', now() at time zone 'Africa/Cairo') at time zone 'Africa/Cairo'
         group by f.followee
         order by count(*) desc, f.followee
         limit 1) top
      where top.followee = p_phone and top.c >= 5);
  end if;
  return case
    when v_star then 'star'
    when v_n >= 500 then 'crown'
    when v_n >= 100 then 'fire'
    when v_n >= 50 then 'gem'
    when v_n >= 10 then 'sprout'
    when exists (select 1 from public.journeys j where j.phone = p_phone and j.finished_at is not null) then 'tree'
  end;
end;
$function$;

-- «رجوع الأعضاء» in the admin: who came back, week by week, and how the journey goes.
create or replace function public.admin_return_stats()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_today date := public._cairo_today();
  v_days  integer := greatest(7, public._setting_int('journey_days', 10));
begin
  if not public.is_admin() then
    raise exception 'لا تملك صلاحية تنفيذ هذه العملية';
  end if;
  return jsonb_build_object(
    'weeks', (
      with r as (
        select m.phone, (m.registered_at at time zone 'Africa/Cairo')::date as d
          from public.members m where m.pin_hash is not null and m.registered_at is not null
      ), w as (
        select (v_today - r.d) / 7 as ago, r.d,
               exists (select 1 from public.activity_days a where a.phone = r.phone and a.day = r.d + 1) as next_day,
               exists (select 1 from public.activity_days a where a.phone = r.phone and a.day between r.d + 3 and r.d + 7) as later
          from r where r.d > v_today - 42
      )
      select coalesce(jsonb_agg(x order by x ->> 'from' desc), '[]'::jsonb) from (
        select jsonb_build_object('from', min(w.d), 'to', max(w.d), 'members', count(*),
                 -- Only who had the time to come back is counted.
                 'next_of', count(*) filter (where w.d < v_today - 1),
                 'next_day', count(*) filter (where w.next_day and w.d < v_today - 1),
                 'later_of', count(*) filter (where w.d < v_today - 7),
                 'later', count(*) filter (where w.later and w.d < v_today - 7)) as x
          from w group by w.ago) q),
    'members', (select count(*) from public.members m where m.pin_hash is not null),
    'push', (select count(distinct t.phone) from public.push_tokens t),
    'started', (select count(*) from public.journeys),
    'finished', (select count(*) from public.journeys j where j.finished_at is not null),
    'active', (select count(*) from public.journeys j
                where j.finished_at is null and v_today < j.started_on + v_days),
    'steps', (select jsonb_object_agg(k, (select count(*) from public.journeys j where k = any (j.done)))
                from unnest(array['follow', 'post', 'comment', 'story', 'draw', 'invite']) k));
end;
$$;

revoke all on function public._journey_steps(text), public._journey_state(text), public._day_tip(text),
  public.my_day(text), public.journey_gift(text), public.admin_return_stats(), public._follow_badge(text)
  from public, anon, authenticated;
grant execute on function public.my_day(text), public.journey_gift(text) to anon, authenticated;
grant execute on function public.admin_return_stats() to authenticated;
notify pgrst, 'reload schema';

-- Speed (review of 11 Dec 2026): follow_suggestions() was the heaviest call (~90 ms on average),
-- and it got slower with every new member and every new follow. Same results, less work:
--   1. members.inviter_phone: the inviter's number, read once from invited_by ("Name (01...)")
--      and indexed, so "whom I invited" no longer reads every member with LIKE.
--   2. follow_stars: last month's ⭐ (most new followers per governorate, at least 5) is
--      computed once an hour instead of for every member card. Last month does not change
--      during this month, so the badge is the same; if the stars are from an older month
--      (the first minutes of a new month), _follow_badge computes them live as before.
--   3. _member_card and _follow_badge in PL/pgSQL: same output, but their plans are kept
--      (an SQL function is planned again on every call: ~1 ms per card, 30 cards a list).
-- Undo: re-create follow_suggestions, _follow_badge and _member_card as in 20270107000000_follow_growth.sql
--       (bodies as on 12 Dec 2026), select cron.unschedule('fw-follow-stars'),
--       drop function public._refresh_follow_stars, drop table public.follow_stars,
--       alter table public.members drop column inviter_phone.

-- 1. The inviter's number ----------------------------------------------------------------
alter table public.members
  add column if not exists inviter_phone text
  generated always as (substring(invited_by from '\((01[0-9]{9})\)\s*$')) stored;
create index if not exists members_inviter_phone_idx
  on public.members (inviter_phone) where inviter_phone is not null;

-- 2. Last month's stars, per governorate -------------------------------------------------
create table if not exists public.follow_stars (
  governorate text primary key,
  phone       text not null,
  followers   integer not null,
  -- The month they are for (its first day, Cairo time).
  month       date not null
);
alter table public.follow_stars enable row level security;
revoke all on public.follow_stars from anon, authenticated;

-- First day of last month, Cairo time.
create or replace function public._last_month_start()
 returns date
 language sql
 stable
 set search_path to 'public'
as $function$
  select (date_trunc('month', now() at time zone 'Africa/Cairo') - interval '1 month')::date;
$function$;

create or replace function public._refresh_follow_stars()
 returns void
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_month date := public._last_month_start();
begin
  delete from public.follow_stars where true;
  insert into public.follow_stars (governorate, phone, followers, month)
  select distinct on (x.governorate) x.governorate, f.followee, count(*), v_month
    from public.member_follows f
    join public.members x on x.phone = f.followee
   where coalesce(x.governorate, '') <> ''
     and f.created_at >= v_month::timestamp at time zone 'Africa/Cairo'
     and f.created_at < (v_month + interval '1 month')::timestamp at time zone 'Africa/Cairo'
   group by x.governorate, f.followee
   order by x.governorate, count(*) desc, f.followee;
  -- A month with no new follows still counts as refreshed (an empty governorate never matches).
  if not found then
    insert into public.follow_stars (governorate, phone, followers, month) values ('', '', 0, v_month);
  end if;
end;
$function$;
revoke all on function public._refresh_follow_stars() from public, anon, authenticated;
revoke all on function public._last_month_start() from public, anon, authenticated;

-- PL/pgSQL (not SQL) so the plans are kept between calls: an SQL function called from
-- another function's query is planned again on every call, about 1 ms per member card.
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
  end;
end;
$function$;

-- Same card as before, in PL/pgSQL for the same reason (it is used by every member list).
create or replace function public._member_card(p_me text, p_phone text)
 returns jsonb
 language plpgsql
 stable security definer
 set search_path to 'public'
as $function$
begin
  return (
    select jsonb_build_object(
      'id', m.id,
      'name', array_to_string((regexp_split_to_array(trim(m.name), '\s+'))[1:2], ' '),
      'avatar', coalesce(m.avatar, ''),
      'governorate', coalesce(m.governorate, ''),
      'following', exists (select 1 from public.member_follows f where f.follower = p_me and f.followee = m.phone),
      'follows_me', exists (select 1 from public.member_follows f where f.follower = m.phone and f.followee = p_me),
      'badge', public._follow_badge(m.phone))
    from public.members m where m.phone = p_phone);
end;
$function$;

select public._refresh_follow_stars();

-- Every hour (cron.schedule() with a job name replaces an existing job of that name).
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('fw-follow-stars', '3 * * * *', 'select public._refresh_follow_stars()');
  else
    raise notice 'pg_cron is not available: _follow_badge computes the stars live';
  end if;
end $$;

-- 4. follow_suggestions: same results, using inviter_phone ---------------------------------
create or replace function public.follow_suggestions(p_phone text)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_gov     text;
  v_inviter text;
begin
  perform public._require_me(p_phone);
  select m.governorate, m.inviter_phone into v_gov, v_inviter from public.members m where m.phone = p_phone;
  return coalesce((
    select jsonb_agg(public._member_card(p_phone, s.phone)
                     || jsonb_build_object('source', s.source, 'mutual', s.mutual)
                     order by s.rank, s.mutual desc, s.followers desc)
      from (select distinct on (c.phone) c.phone, c.source, c.rank, c.mutual, c.followers
              from (
                -- who invited me / whom I invited / my contacts
                select t.phone,
                       case when t.phone = v_inviter
                              or t.phone in (select r.inviter_phone from public.referral_signups r where r.new_phone = p_phone)
                            then 'inviter'
                            when exists (select 1 from public.contacts c
                                          where c.owner_phone = p_phone and c.phone = t.phone)
                            then 'contact' else 'tree' end as source,
                       case when t.phone = v_inviter then 0
                            when exists (select 1 from public.contacts c
                                          where c.owner_phone = p_phone and c.phone = t.phone)
                            then 1 else 2 end as rank,
                       0 as mutual,
                       (select count(*) from public.member_follows f where f.followee = t.phone) as followers
                  from (select c.phone from public.contacts c where c.owner_phone = p_phone
                        union
                        select m.phone from public.members m where m.inviter_phone = p_phone
                        union
                        select r.new_phone from public.referral_signups r where r.inviter_phone = p_phone
                        union
                        select v_inviter where v_inviter is not null
                        union
                        select r.inviter_phone from public.referral_signups r where r.new_phone = p_phone) t
                union all
                -- who follows me (follow back)
                select f.follower, 'follows_you', 1, 0, 0 from public.member_follows f where f.followee = p_phone
                union all
                -- friends of the people I follow
                select f2.followee, 'friend_of_friend', 3, count(*)::int, 0
                  from public.member_follows f1
                  join public.member_follows f2 on f2.follower = f1.followee
                 where f1.follower = p_phone
                 group by f2.followee
                union all
                -- my governorate's most followed, then all Egypt's
                (select f.followee, case when x.governorate = v_gov then 'governorate' else 'popular' end,
                        case when x.governorate = v_gov then 4 else 5 end, 0, count(*)::int
                   from public.member_follows f join public.members x on x.phone = f.followee
                  group by f.followee, x.governorate
                  order by (x.governorate = v_gov) desc, count(*) desc
                  limit 40)
              ) c
              join public.members m on m.phone = c.phone
             where c.phone <> p_phone and m.pin_hash is not null
               and (m.banned_until is null or m.banned_until < now())
               and not exists (select 1 from public.member_follows f where f.follower = p_phone and f.followee = c.phone)
               and not exists (select 1 from public.member_blocks b
                                where (b.blocker = p_phone and b.blocked = c.phone)
                                   or (b.blocker = c.phone and b.blocked = p_phone))
             order by c.phone, c.rank) s
     limit 30), '[]'::jsonb);
end;
$function$;

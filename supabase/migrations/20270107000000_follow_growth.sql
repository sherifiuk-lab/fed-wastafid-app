-- =====================================================================
-- Migration 39: more followers between members.
--   1. Joining from someone's invite (their link or their tree) makes both follow each other.
--   2. follow_suggestions(): same arguments, wider: who invited me, my contacts, my tree,
--      friends of the people I follow, my governorate, the most followed (with `source`, `mutual`).
--      follow_many(): «تابع الكل».
--   4. public_member_card(): what a shared profile link shows before signing in.
--   5. Every 3 days at most: «٥ بيتابعوك ولسه مابتتابعهمش» (only when someone new followed);
--      my_followback() lists them.
--   6. Badges by followers (🌱 10, 💎 50, 🔥 100, 👑 500) and ⭐ «نجم المحافظة» (last month's most
--      new followers in a governorate); _member_card() adds `badge` (same arguments);
--      follow_leaderboard(): new followers this month, per governorate or all Egypt.
-- Re-runnable; nothing is renamed or removed (HANDOFF §0 rule 6).
-- =====================================================================

create table if not exists public.followback_reminders (
  phone   text primary key,
  sent_at timestamptz not null default now()
);
alter table public.followback_reminders enable row level security;
drop policy if exists "followback_reminders: admin all" on public.followback_reminders;
create policy "followback_reminders: admin all" on public.followback_reminders
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

create index if not exists member_follows_created_idx on public.member_follows (created_at);

-- ---------------------------------------------------------------------
-- 6. Badges
-- ---------------------------------------------------------------------
create or replace function public._follow_badge(p_phone text)
returns text
language sql
stable
security definer
set search_path = public
as $$
  with me as (
    select m.phone, m.governorate,
           (select count(*) from public.member_follows f where f.followee = m.phone) as n
      from public.members m where m.phone = p_phone
  ), star as (
    -- Last month's most new followers in my governorate (at least 5).
    select f.followee, count(*) as c
      from public.member_follows f
      join public.members x on x.phone = f.followee
      join me on coalesce(me.governorate, '') <> '' and x.governorate = me.governorate
     where f.created_at >= (date_trunc('month', now() at time zone 'Africa/Cairo') - interval '1 month') at time zone 'Africa/Cairo'
       and f.created_at < date_trunc('month', now() at time zone 'Africa/Cairo') at time zone 'Africa/Cairo'
     group by f.followee
     order by count(*) desc, f.followee
     limit 1
  )
  select case
    when exists (select 1 from star where star.followee = p_phone and star.c >= 5) then 'star'
    when (select n from me) >= 500 then 'crown'
    when (select n from me) >= 100 then 'fire'
    when (select n from me) >= 50 then 'gem'
    when (select n from me) >= 10 then 'sprout'
  end;
$$;

create or replace function public._member_card(p_me text, p_phone text)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'id', m.id,
    'name', array_to_string((regexp_split_to_array(trim(m.name), '\s+'))[1:2], ' '),
    'avatar', coalesce(m.avatar, ''),
    'governorate', coalesce(m.governorate, ''),
    'following', exists (select 1 from public.member_follows f where f.follower = p_me and f.followee = m.phone),
    'follows_me', exists (select 1 from public.member_follows f where f.follower = m.phone and f.followee = p_me),
    'badge', public._follow_badge(m.phone))
  from public.members m where m.phone = p_phone;
$$;

-- ---------------------------------------------------------------------
-- 1. An invite makes friends
-- ---------------------------------------------------------------------
create or replace function public._make_friends(p_a text, p_b text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_a is null or p_b is null or p_a = p_b
     or not exists (select 1 from public.members m where m.phone = p_a and m.pin_hash is not null)
     or not exists (select 1 from public.members m where m.phone = p_b and m.pin_hash is not null)
     or exists (select 1 from public.member_blocks b
                 where (b.blocker = p_a and b.blocked = p_b) or (b.blocker = p_b and b.blocked = p_a)) then
    return;
  end if;
  insert into public.member_follows (follower, followee) values (p_a, p_b), (p_b, p_a) on conflict do nothing;
  insert into public.follow_notices (follower, followee) values (p_a, p_b), (p_b, p_a) on conflict do nothing;
end;
$$;

create or replace function public._friends_on_join()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.pin_hash is not null and (tg_op = 'INSERT' or old.pin_hash is null) then
    perform public._make_friends(new.phone, substring(new.invited_by from '\((01[0-9]{9})\)\s*$'));
  end if;
  return new;
end;
$$;
drop trigger if exists members_friends_on_join on public.members;
create trigger members_friends_on_join
  after insert or update of pin_hash on public.members
  for each row execute function public._friends_on_join();

create or replace function public._friends_on_referral()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public._make_friends(new.new_phone, new.inviter_phone);
  return new;
end;
$$;
drop trigger if exists referral_signups_friends on public.referral_signups;
create trigger referral_signups_friends
  after insert on public.referral_signups
  for each row execute function public._friends_on_referral();

-- ---------------------------------------------------------------------
-- 2. Suggestions and «تابع الكل»
-- ---------------------------------------------------------------------
create or replace function public.follow_suggestions(p_phone text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_gov text;
begin
  perform public._require_me(p_phone);
  select m.governorate into v_gov from public.members m where m.phone = p_phone;
  return coalesce((
    select jsonb_agg(public._member_card(p_phone, s.phone)
                     || jsonb_build_object('source', s.source, 'mutual', s.mutual)
                     order by s.rank, s.mutual desc, s.followers desc)
      from (select distinct on (c.phone) c.phone, c.source, c.rank, c.mutual, c.followers
              from (
                -- who invited me / whom I invited / my contacts
                select m.phone,
                       case when m.phone = substring(me.invited_by from '\((01[0-9]{9})\)\s*$')
                              or m.phone in (select r.inviter_phone from public.referral_signups r where r.new_phone = p_phone)
                            then 'inviter'
                            when c.phone is not null then 'contact' else 'tree' end as source,
                       case when m.phone = substring(me.invited_by from '\((01[0-9]{9})\)\s*$') then 0
                            when c.phone is not null then 1 else 2 end as rank,
                       0 as mutual,
                       (select count(*) from public.member_follows f where f.followee = m.phone) as followers
                  from public.members m
                  cross join (select x.invited_by from public.members x where x.phone = p_phone) me
                  left join public.contacts c on c.owner_phone = p_phone and c.phone = m.phone
                 where c.phone is not null
                    or m.invited_by like '%(' || p_phone || ')'
                    or m.phone in (select r.new_phone from public.referral_signups r where r.inviter_phone = p_phone)
                    or m.phone = substring(me.invited_by from '\((01[0-9]{9})\)\s*$')
                    or m.phone in (select r.inviter_phone from public.referral_signups r where r.new_phone = p_phone)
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
$$;

create or replace function public.follow_many(p_phone text, p_targets uuid[])
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  t uuid;
  n integer := 0;
begin
  perform public._require_me(p_phone);
  foreach t in array (coalesce(p_targets, '{}'::uuid[]))[1:50] loop
    begin
      perform public.follow_member(p_phone, t, true);
      n := n + 1;
    exception when others then
      null;                                     -- unavailable or the daily limit: skip
    end;
  end loop;
  return jsonb_build_object('followed', n);
end;
$$;

-- ---------------------------------------------------------------------
-- 4. A shared profile link, before signing in
-- ---------------------------------------------------------------------
create or replace function public.public_member_card(p_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'id', m.id,
    'name', array_to_string((regexp_split_to_array(trim(m.name), '\s+'))[1:2], ' '),
    'avatar', coalesce(m.avatar, ''),
    'governorate', coalesce(m.governorate, ''),
    'followers_count', (select count(*) from public.member_follows f where f.followee = m.phone),
    'posts_count', (select count(*) from public.posts p
                     where p.author = m.phone and p.visibility = 'public' and p.hidden_at is null),
    'badge', public._follow_badge(m.phone))
  from public.members m
  where m.id = p_id and m.pin_hash is not null and (m.banned_until is null or m.banned_until < now());
$$;

-- My own card to share: the public card plus how many joined from me.
create or replace function public.my_share_card(p_phone text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  perform public._require_me(p_phone);
  select m.id into v_id from public.members m where m.phone = p_phone;
  return public.public_member_card(v_id) || jsonb_build_object(
    'tree_count', (select count(*) from public.members m
                    where m.pin_hash is not null and m.phone <> p_phone
                      and (m.invited_by like '%(' || p_phone || ')'
                           or m.phone in (select r.new_phone from public.referral_signups r
                                           where r.inviter_phone = p_phone))));
end;
$$;

-- ---------------------------------------------------------------------
-- 5. «تابعهم برضه»: every 3 days at most, only when someone new followed
-- ---------------------------------------------------------------------
create or replace function public.my_followback(p_phone text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  perform public._require_me(p_phone);
  return coalesce((
    select jsonb_agg(public._member_card(p_phone, f.follower) || jsonb_build_object('since', f.created_at)
                     order by f.created_at desc)
      from public.member_follows f
      join public.members m on m.phone = f.follower
     where f.followee = p_phone and m.pin_hash is not null
       and (m.banned_until is null or m.banned_until < now())
       and not exists (select 1 from public.member_follows b where b.follower = p_phone and b.followee = f.follower)
       and not exists (select 1 from public.member_blocks x
                        where (x.blocker = p_phone and x.blocked = f.follower)
                           or (x.blocker = f.follower and x.blocked = p_phone))), '[]'::jsonb);
end;
$$;

create or replace function public.send_followback_reminders()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  r record;
  n integer := 0;
begin
  for r in
    select f.followee as phone, count(*) as pending,
           (array_agg(array_to_string((regexp_split_to_array(trim(m.name), '\s+'))[1:1], ' ')
                      order by f.created_at desc))[1:2] as names
      from public.member_follows f
      join public.members m on m.phone = f.follower
      join public.members me on me.phone = f.followee
      left join public.followback_reminders fr on fr.phone = f.followee
     where me.pin_hash is not null and m.pin_hash is not null
       and not exists (select 1 from public.member_follows b where b.follower = f.followee and b.followee = f.follower)
       and not exists (select 1 from public.member_blocks x
                        where (x.blocker = f.followee and x.blocked = f.follower)
                           or (x.blocker = f.follower and x.blocked = f.followee))
       and (fr.sent_at is null or fr.sent_at < now() - interval '3 days')
     group by f.followee, fr.sent_at
    having max(f.created_at) > coalesce(fr.sent_at, '-infinity'::timestamptz)
  loop
    perform public._notify(r.phone, 'system',
      r.pending::text || ' بيتابعوك ولسه مابتتابعهمش 👀',
      array_to_string(r.names, ' و') || case when r.pending > 2 then ' و' || (r.pending - 2)::text || ' تانيين' else '' end
        || '، تابعهم برضه وتبقوا أصحاب',
      jsonb_build_object('followback', true, 'route', '/follow-back'), true);
    insert into public.followback_reminders (phone, sent_at) values (r.phone, now())
    on conflict (phone) do update set sent_at = now();
    n := n + 1;
  end loop;
  return n;
end;
$$;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    -- 17:00 UTC = 19:00 in Cairo in winter.
    perform cron.schedule('fw-followback', '0 17 * * *', 'select public.send_followback_reminders()');
  end if;
end $$;

-- ---------------------------------------------------------------------
-- 6. «الأكثر متابعة»: new followers this month
-- ---------------------------------------------------------------------
create or replace function public.follow_leaderboard(p_phone text, p_scope text default 'governorate')
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_gov     text;
  v_country boolean := coalesce(p_scope, '') = 'country';
  v_since   timestamptz := date_trunc('month', now() at time zone 'Africa/Cairo') at time zone 'Africa/Cairo';
  v_total   integer;
begin
  perform public._require_me(p_phone);
  select m.governorate into v_gov from public.members m where m.phone = p_phone;
  if not v_country and coalesce(v_gov, '') = '' then
    v_country := true;
  end if;
  select count(*) into v_total from public.member_follows f where f.followee = p_phone;
  return (
    with scores as (
      select f.followee as phone, count(*)::int as gained
        from public.member_follows f
        join public.members m on m.phone = f.followee
       where f.created_at >= v_since and m.pin_hash is not null
         and (m.banned_until is null or m.banned_until < now())
         and (v_country or m.governorate = v_gov)
       group by f.followee
    ), ranked as (
      select s.*, row_number() over (order by s.gained desc, s.phone) as pos from scores s
    )
    select jsonb_build_object(
      'scope', case when v_country then 'country' else 'governorate' end,
      'governorate', case when v_country then '' else v_gov end,
      'top', coalesce((select jsonb_agg(public._member_card(p_phone, r.phone)
                                        || jsonb_build_object('rank', r.pos, 'gained', r.gained,
                                                              'me', r.phone = p_phone,
                                                              'followers', (select count(*) from public.member_follows f where f.followee = r.phone))
                                        order by r.pos)
                         from ranked r where r.pos <= 20), '[]'::jsonb),
      'me', jsonb_build_object(
        'rank', (select r.pos from ranked r where r.phone = p_phone),
        'gained', coalesce((select r.gained from ranked r where r.phone = p_phone), 0),
        'followers', v_total,
        'badge', public._follow_badge(p_phone),
        'next', case when v_total < 10 then 10 when v_total < 50 then 50 when v_total < 100 then 100
                     when v_total < 500 then 500 end)));
end;
$$;

create or replace function public._notif_category(p_kind text, p_data jsonb)
returns text
language sql
immutable
set search_path = public
as $$
  select case
    when coalesce(p_data, '{}'::jsonb) ? 'post' then 'posts'
    when coalesce(p_data, '{}'::jsonb) ?| array['follow', 'followback'] then 'follows'
    when p_kind = 'draw_win' then 'system'
    when p_kind like 'draw\_%' then 'draws'
    when p_kind = 'points' then 'points'
    when p_kind = 'ad_new' or coalesce(p_data, '{}'::jsonb) ? 'offer' then 'offers'
    when coalesce(p_data, '{}'::jsonb) ?| array['greeting', 'reminder', 'birthday'] then 'birthday'
    else 'system'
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


revoke execute on function public._follow_badge(text) from public, anon, authenticated;
revoke execute on function public._make_friends(text, text) from public, anon, authenticated;
revoke execute on function public._friends_on_join() from public, anon, authenticated;
revoke execute on function public._friends_on_referral() from public, anon, authenticated;
revoke execute on function public.send_followback_reminders() from public, anon, authenticated;
do $$
declare
  f text;
begin
  foreach f in array array['follow_many(text, uuid[])', 'public_member_card(uuid)', 'my_followback(text)',
                           'follow_leaderboard(text, text)', 'my_share_card(text)'] loop
    execute format('revoke execute on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to anon, authenticated', f);
  end loop;
end $$;

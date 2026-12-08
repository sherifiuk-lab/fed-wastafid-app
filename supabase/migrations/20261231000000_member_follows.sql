-- =====================================================================
-- Migration 32: follow members («تابع»), like the big social apps.
--   member_follows: one-way, no approval. Two members who follow each other are «أصحاب».
--   member_blocks: a blocked member cannot follow the blocker, and existing follows are removed.
--   follow_notices: «بدأ يتابعك» is sent once per pair, even after unfollow and follow again.
--   Members are addressed by members.id, never by phone (lists show no phone numbers).
--   No points for following, so nobody builds follow rings for points.
--   my_tree() and presence_leaderboard_v2() add id and the follow state (same arguments);
--   friends_birthdays() also covers the members I follow.
-- Re-runnable; nothing is renamed or removed (HANDOFF §0 rule 6).
-- =====================================================================

create table if not exists public.member_follows (
  follower   text        not null,
  followee   text        not null,
  created_at timestamptz not null default now(),
  primary key (follower, followee),
  constraint member_follows_self check (follower <> followee)
);
create index if not exists member_follows_followee_idx on public.member_follows (followee);

create table if not exists public.member_blocks (
  blocker    text        not null,
  blocked    text        not null,
  created_at timestamptz not null default now(),
  primary key (blocker, blocked)
);

create table if not exists public.follow_notices (
  follower text not null,
  followee text not null,
  primary key (follower, followee)
);

do $$
declare
  t text;
begin
  foreach t in array array['member_follows', 'member_blocks', 'follow_notices'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "%s: admin all" on public.%I', t, t);
    execute format('create policy "%s: admin all" on public.%I for all to authenticated '
                   'using (public.is_admin()) with check (public.is_admin())', t, t);
  end loop;
end $$;

-- A registered member's public card: two names, photo, governorate, and how we are linked.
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
    'follows_me', exists (select 1 from public.member_follows f where f.follower = m.phone and f.followee = p_me))
  from public.members m where m.phone = p_phone;
$$;

create or replace function public.follow_member(p_phone text, p_target uuid, p_on boolean default true)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_t   public.members;
  v_me  public.members;
begin
  perform public._require_me(p_phone);
  select * into v_t from public.members m where m.id = p_target;
  if not found or v_t.pin_hash is null or v_t.phone = p_phone
     or (v_t.banned_until is not null and v_t.banned_until > now()) then
    raise exception 'العضو ده مش متاح';
  end if;
  if not coalesce(p_on, true) then
    delete from public.member_follows where follower = p_phone and followee = v_t.phone;
    return public._member_card(p_phone, v_t.phone);
  end if;
  if exists (select 1 from public.member_blocks b
              where (b.blocker = v_t.phone and b.blocked = p_phone)
                 or (b.blocker = p_phone and b.blocked = v_t.phone)) then
    raise exception 'العضو ده مش متاح';
  end if;
  if (select count(*) from public.member_follows f
       where f.follower = p_phone and f.created_at > now() - interval '24 hours') >= 200 then
    raise exception 'تابعت ناس كتير النهارده، كمّل بكرة';
  end if;
  insert into public.member_follows (follower, followee) values (p_phone, v_t.phone)
  on conflict do nothing;
  -- «بدأ يتابعك» once per pair.
  insert into public.follow_notices (follower, followee) values (p_phone, v_t.phone)
  on conflict do nothing;
  if found then
    select * into v_me from public.members m where m.phone = p_phone;
    perform public._notify(v_t.phone, 'system',
      'متابع جديد: ' || array_to_string((regexp_split_to_array(trim(v_me.name), '\s+'))[1:2], ' '),
      'افتح شجرتي وتابعه برضه علشان تبقوا أصحاب.',
      jsonb_build_object('follow', v_me.id, 'route', '/tree'),
      not exists (select 1 from public.user_notifications n
                   where n.phone = v_t.phone and n.data ? 'follow'
                     and n.created_at > now() - interval '1 hour'));
  end if;
  return public._member_card(p_phone, v_t.phone);
end;
$$;

-- Stop someone following me (they are not told).
create or replace function public.remove_follower(p_phone text, p_target uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public._require_me(p_phone);
  delete from public.member_follows f
   using public.members m
   where m.id = p_target and f.follower = m.phone and f.followee = p_phone;
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.block_member(p_phone text, p_target uuid, p_on boolean default true)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_t text;
begin
  perform public._require_me(p_phone);
  select m.phone into v_t from public.members m where m.id = p_target;
  if v_t is null or v_t = p_phone then
    raise exception 'العضو ده مش متاح';
  end if;
  if coalesce(p_on, true) then
    insert into public.member_blocks (blocker, blocked) values (p_phone, v_t) on conflict do nothing;
    delete from public.member_follows
     where (follower = p_phone and followee = v_t) or (follower = v_t and followee = p_phone);
  else
    delete from public.member_blocks where blocker = p_phone and blocked = v_t;
  end if;
  return jsonb_build_object('ok', true);
end;
$$;

-- Counts and both lists (newest first, 200 each).
create or replace function public.my_follows(p_phone text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public._require_me(p_phone);
  return jsonb_build_object(
    'followers_count', (select count(*) from public.member_follows f where f.followee = p_phone),
    'following_count', (select count(*) from public.member_follows f where f.follower = p_phone),
    'friends_count', (select count(*) from public.member_follows a
                       join public.member_follows b on b.follower = a.followee and b.followee = a.follower
                      where a.follower = p_phone),
    'followers', coalesce((select jsonb_agg(public._member_card(p_phone, x.follower) order by x.created_at desc)
                             from (select f.follower, f.created_at from public.member_follows f
                                    where f.followee = p_phone order by f.created_at desc limit 200) x), '[]'::jsonb),
    'following', coalesce((select jsonb_agg(public._member_card(p_phone, x.followee) order by x.created_at desc)
                             from (select f.followee, f.created_at from public.member_follows f
                                    where f.follower = p_phone order by f.created_at desc limit 200) x), '[]'::jsonb));
end;
$$;

-- «ناس تعرفهم»: registered members from my tree and my contacts that I do not follow yet.
create or replace function public.follow_suggestions(p_phone text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public._require_me(p_phone);
  return coalesce((
    select jsonb_agg(public._member_card(p_phone, s.phone) || jsonb_build_object('source', s.source))
      from (select distinct on (m.phone) m.phone,
                   case when c.phone is not null then 'contact' else 'tree' end as source
              from public.members m
              left join public.contacts c on c.owner_phone = p_phone and c.phone = m.phone
             where m.phone <> p_phone and m.pin_hash is not null
               and (m.banned_until is null or m.banned_until < now())
               and (c.phone is not null
                    or m.invited_by like '%(' || p_phone || ')'
                    or m.phone in (select r.new_phone from public.referral_signups r where r.inviter_phone = p_phone)
                    or m.phone in (select f.follower from public.member_follows f where f.followee = p_phone))
               and not exists (select 1 from public.member_follows f where f.follower = p_phone and f.followee = m.phone)
               and not exists (select 1 from public.member_blocks b
                                where (b.blocker = p_phone and b.blocked = m.phone)
                                   or (b.blocker = m.phone and b.blocked = p_phone))
             limit 30) s), '[]'::jsonb);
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
             jsonb_build_object('name', t.name, 'phone', t.phone, 'id', t.id,
                                'following', exists (select 1 from public.member_follows f
                                                      where f.follower = p_phone and f.followee = t.phone),
                                'follows_me', exists (select 1 from public.member_follows f
                                                       where f.follower = t.phone and f.followee = p_phone),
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
                 'me', r.phone = p_phone, 'id', m.id,
                 'following', exists (select 1 from public.member_follows f
                                       where f.follower = p_phone and f.followee = r.phone),
                 'birthday', (coalesce(m.show_birthday_badge, false) and m.birth_month is not null and public._next_birthday(m.birth_day, m.birth_month, public._cairo_today()) = public._cairo_today())) order by r.pos)
          from ranked r join public.members m on m.phone = r.phone
         where r.pos <= 10), '[]'::jsonb),
      'me', (select jsonb_build_object('rank', r.pos, 'days', r.days) from ranked r where r.phone = p_phone)));
end;
$$;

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
                                    where r.inviter_phone = p_phone)
                    or m.phone in (select f.followee from public.member_follows f
                                    where f.follower = p_phone))
             limit 1000) x
     where x.nb - v_today <= 14), '[]'::jsonb);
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

revoke execute on function public._member_card(text, text) from public, anon, authenticated;
revoke execute on function public.follow_member(text, uuid, boolean) from public, anon, authenticated;
grant execute on function public.follow_member(text, uuid, boolean) to anon, authenticated;
revoke execute on function public.remove_follower(text, uuid) from public, anon, authenticated;
grant execute on function public.remove_follower(text, uuid) to anon, authenticated;
revoke execute on function public.block_member(text, uuid, boolean) from public, anon, authenticated;
grant execute on function public.block_member(text, uuid, boolean) to anon, authenticated;
revoke execute on function public.my_follows(text) from public, anon, authenticated;
grant execute on function public.my_follows(text) to anon, authenticated;
revoke execute on function public.follow_suggestions(text) from public, anon, authenticated;
grant execute on function public.follow_suggestions(text) to anon, authenticated;

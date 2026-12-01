-- =====================================================================
-- Engagement round (owner's request, 2026-12). Idempotent.
--
--   1. Advertiser rewards: points are always deducted, a minimum entry cost (setting),
--      prize codes generated when none are given, an optional contact e-mail; the owner
--      sees each draw's winners (name + phone); winners see how to reach the owner.
--   2. Daily streak: a point for the first open each Cairo day, a bonus every 7 days.
--   3. Monthly leaderboard (all Egypt or one governorate) + the admin's prize text.
--   4. Advertiser pages and follows; followers hear about new offers.
--   5. Coupons bought with points (code / QR), confirmed by the advertiser.
--   6. Fraud signals for the admin.
--
-- Legacy RPCs keep their names, arguments and behaviour (HANDOFF §0 rule 6).
-- member_submit_reward() (added in this rebuild) gains an optional e-mail argument.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 0. Settings and helpers
-- ---------------------------------------------------------------------

insert into public.settings (key, value) values
  ('advertiser_min_reward_points', '5'::jsonb),
  ('points_per_checkin',           '1'::jsonb),
  ('streak_bonus',                 '5'::jsonb),
  ('leaderboard_prize',            '""'::jsonb)
on conflict (key) do nothing;

-- "FW-7K2D-9QXA": 8 characters without look-alikes (no 0/O, 1/I).
create or replace function public._prize_code()
returns text
language sql
volatile
set search_path = public, extensions
as $$
  select 'FW-' || string_agg(substr('23456789ABCDEFGHJKLMNPQRSTUVWXYZ',
                                    1 + (get_byte(b, i) % 32), 1), ''
                             order by i)
         filter (where i < 4)
         || '-' ||
         string_agg(substr('23456789ABCDEFGHJKLMNPQRSTUVWXYZ', 1 + (get_byte(b, i) % 32), 1), ''
                    order by i) filter (where i >= 4)
    from (select extensions.gen_random_bytes(8) as b) r, generate_series(0, 7) i;
$$;

create or replace function public._cairo_today()
returns date
language sql
stable
set search_path = public
as $$ select (now() at time zone 'Africa/Cairo')::date $$;

-- Coupons tables (section 5) come first: advertiser pages read them.
create table if not exists public.coupons (
  id          uuid        primary key default gen_random_uuid(),
  owner_phone text,                                   -- null = the admin's
  title       text        not null,
  description text        not null default '',
  points_cost integer     not null,
  quantity    integer     not null,
  remaining   integer     not null,
  expires_at  timestamptz,
  status      text        not null default 'published',
  review_note text        not null default '',
  created_at  timestamptz not null default now(),
  constraint coupons_status_check check (status in ('published', 'pending', 'rejected')),
  constraint coupons_numbers check (points_cost between 1 and 100000 and quantity between 1 and 100000
                                    and remaining between 0 and quantity),
  constraint coupons_title_len check (char_length(title) between 1 and 120)
);
create index if not exists coupons_owner_idx on public.coupons (owner_phone);

create table if not exists public.coupon_redemptions (
  id         uuid        primary key default gen_random_uuid(),
  coupon_id  uuid        not null references public.coupons (id) on delete cascade,
  phone      text        not null,
  code       text        not null unique,
  points     integer     not null,
  created_at timestamptz not null default now(),
  used_at    timestamptz,
  constraint coupon_redemptions_once unique (coupon_id, phone)
);
create index if not exists coupon_redemptions_phone_idx on public.coupon_redemptions (phone, created_at desc);

alter table public.coupons            enable row level security;
alter table public.coupon_redemptions enable row level security;
drop policy if exists "coupons: admin all" on public.coupons;
create policy "coupons: admin all" on public.coupons
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists "coupons: public read" on public.coupons;
create policy "coupons: public read" on public.coupons
  for select to anon, authenticated
  using ((status = 'published' and (expires_at is null or expires_at > now())) or public.is_admin());
drop policy if exists "coupon_redemptions: admin all" on public.coupon_redemptions;
create policy "coupon_redemptions: admin all" on public.coupon_redemptions
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- ---------------------------------------------------------------------
-- 1. Advertiser rewards
-- ---------------------------------------------------------------------

alter table public.rewards         add column if not exists contact_email text not null default '';
alter table public.reward_requests add column if not exists contact_email text not null default '';

drop function if exists public.member_submit_reward(text, text, text, integer, integer, integer, integer, boolean, text, text);

-- Members' rewards always deduct points, cost at least the admin's minimum, and always
-- carry a way to receive the prize (codes are generated when none are given).
create or replace function public.member_submit_reward(
  p_phone text, p_title text, p_description text, p_points integer, p_min integer,
  p_winners integer, p_countdown integer, p_deduct boolean, p_codes text, p_link text,
  p_email text default '')
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id    uuid;
  v_name  text;
  v_min   integer := public._setting_int('advertiser_min_reward_points', 5);
  v_codes text    := trim(coalesce(p_codes, ''));
  v_email text    := lower(trim(coalesce(p_email, '')));
begin
  perform public._require_me(p_phone);
  if not exists (select 1 from public.members m where m.phone = p_phone and m.can_create_rewards) then
    raise exception 'ماعندكش صلاحية إنشاء جوايز، كلّم الإدارة';
  end if;
  if coalesce(trim(p_title), '') = '' then
    raise exception 'اكتب اسم الجايزة';
  end if;
  if coalesce(p_points, 0) < 1 or coalesce(p_min, 0) not between 1 and 100000
     or coalesce(p_winners, 0) not between 1 and 100 or coalesce(p_countdown, 0) not between 1 and 1439 then
    raise exception 'راجع أرقام الجايزة';
  end if;
  if p_points < v_min then
    raise exception 'أقل عدد نقاط للاشتراك في جايزة معلن هو %', v_min;
  end if;
  if coalesce(trim(p_link), '') <> '' and trim(p_link) !~* '^https?://' then
    raise exception 'الرابط لازم يبدأ بـ https://';
  end if;
  if v_email <> '' and v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'البريد الإلكتروني مش صحيح';
  end if;
  if v_codes = '' and coalesce(trim(p_link), '') = '' then
    select string_agg(public._prize_code(), E'\n') into v_codes from generate_series(1, p_winners);
  end if;

  insert into public.reward_requests (owner_phone, title, description, points, min_participants, winners_count,
                                      countdown_minutes, deduct_points, prize_codes, prize_link, contact_email)
  values (p_phone, left(trim(p_title), 120), left(trim(coalesce(p_description, '')), 2000), p_points, p_min,
          p_winners, p_countdown, true, left(v_codes, 20000), left(trim(coalesce(p_link, '')), 500),
          left(v_email, 200))
  returning id into v_id;

  select m.name into v_name from public.members m where m.phone = p_phone;
  if public._needs_approval() then
    insert into public.admin_notifications (title, body)
    values ('جايزة مستنية موافقتك', v_name || ' (' || p_phone || '): ' || left(trim(p_title), 120));
    return jsonb_build_object('id', v_id, 'status', 'pending');
  end if;
  perform public._approve_reward_request(v_id);
  insert into public.admin_notifications (title, body)
  values ('جايزة جديدة من عضو', v_name || ' (' || p_phone || '): ' || left(trim(p_title), 120));
  return jsonb_build_object('id', v_id, 'status', 'approved');
end;
$$;

-- Approval copies the contact e-mail too (replaces the version from 20261205).
create or replace function public._approve_reward_request(p_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_req    public.reward_requests;
  v_reward uuid;
  v_name   text;
begin
  select * into v_req from public.reward_requests r where r.id = p_id for update;
  if not found or v_req.status = 'approved' then
    return v_req.reward_id;
  end if;
  select m.name into v_name from public.members m where m.phone = v_req.owner_phone;
  insert into public.rewards (title, description, points, sort_order, min_participants, winners_count,
                              sponsor_name, deduct_points, countdown_minutes, owner_phone, contact_email)
  values (v_req.title, v_req.description, v_req.points,
          coalesce((select max(w.sort_order) + 1 from public.rewards w), 0),
          v_req.min_participants, v_req.winners_count,
          coalesce(nullif(v_req.sponsor_name, ''), v_name, ''), true,
          v_req.countdown_minutes, v_req.owner_phone, v_req.contact_email)
  returning id into v_reward;
  insert into public.reward_secrets (reward_id, prize_codes, prize_link)
  values (v_reward, v_req.prize_codes, v_req.prize_link);
  update public.reward_requests
     set status = 'approved', reward_id = v_reward, reviewed_at = now(), review_note = ''
   where id = p_id;
  return v_reward;
end;
$$;

-- The owner's rewards with their current round and the winners of the latest draw.
create or replace function public.my_reward_results(p_phone text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  perform public._require_me(p_phone);
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'reward_id', w.id, 'title', w.title, 'points', w.points,
             'round_status', r.status, 'joined',
             (select count(*) from public.draw_entries e where e.round_id = r.id),
             'min', r.min_participants, 'draw_at', r.draw_at,
             'last_drawn_at', d.drawn_at,
             'winners', coalesce((
               select jsonb_agg(jsonb_build_object('rank', dw.rank, 'name', dw.name, 'phone', dw.phone,
                                                   'claimed', dw.claimed_at is not null)
                                order by dw.rank)
                 from public.draw_winners dw where dw.round_id = d.id), '[]'::jsonb))
           order by w.created_at desc)
      from public.rewards w
      left join lateral (select * from public.draw_rounds x
                          where x.reward_id = w.id and x.status <> 'cancelled'
                          order by x.created_at desc limit 1) r on true
      left join lateral (select * from public.draw_rounds y
                          where y.reward_id = w.id and y.status = 'drawn'
                          order by y.drawn_at desc limit 1) d on true
     where w.owner_phone = p_phone), '[]'::jsonb);
end;
$$;

-- How the winner reaches whoever gives the prize (the owner, or the admin's WhatsApp).
create or replace function public.prize_contact(p_round_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_me    text := public._session_phone();
  v_round public.draw_rounds;
  v_owner public.members;
  v_email text;
begin
  if v_me is null then
    raise exception 'انتهت الجلسة، سجّل الدخول مرة أخرى' using errcode = '28000';
  end if;
  if not exists (select 1 from public.draw_winners w where w.round_id = p_round_id and w.phone = v_me) then
    raise exception 'الجايزة دي للفايز بس';
  end if;
  select * into v_round from public.draw_rounds r where r.id = p_round_id;
  select w.contact_email into v_email from public.rewards w where w.id = v_round.reward_id;
  select m.* into v_owner from public.members m
    join public.rewards w on w.owner_phone = m.phone
   where w.id = v_round.reward_id;
  if v_owner.phone is not null then
    return jsonb_build_object('kind', 'owner', 'name', v_owner.name, 'phone', v_owner.phone,
                              'email', coalesce(v_email, ''));
  end if;
  return jsonb_build_object('kind', 'admin', 'name', '',
                            'phone', coalesce((select s.value #>> '{}' from public.settings s
                                                where s.key = 'admin_phone'), ''),
                            'email', '');
end;
$$;

-- Roles also tell the reward form the minimum entry cost (an added key only).
create or replace function public.my_roles(p_phone text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  perform public._require_me(p_phone);
  return (select jsonb_build_object('advertiser', m.can_advertise, 'rewards', m.can_create_rewards,
                                    'needs_approval', public._needs_approval(),
                                    'min_reward_points', public._setting_int('advertiser_min_reward_points', 5))
            from public.members m where m.phone = p_phone);
end;
$$;

-- ---------------------------------------------------------------------
-- 2. Daily streak
-- ---------------------------------------------------------------------

create table if not exists public.daily_checkins (
  phone   text    not null,
  day     date    not null,
  streak  integer not null,
  awarded integer not null default 0,
  primary key (phone, day)
);
alter table public.daily_checkins enable row level security;
drop policy if exists "daily_checkins: admin all" on public.daily_checkins;
create policy "daily_checkins: admin all" on public.daily_checkins
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- First open of the (Cairo) day: +points_per_checkin, and +streak_bonus every 7th day in a row.
create or replace function public.daily_checkin(p_phone text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_today  date := public._cairo_today();
  v_prev   integer;
  v_streak integer;
  v_award  integer;
  v_row    public.daily_checkins;
begin
  perform public._require_me(p_phone);
  select * into v_row from public.daily_checkins c where c.phone = p_phone and c.day = v_today;
  if found then
    return jsonb_build_object('already', true, 'streak', v_row.streak, 'awarded', 0);
  end if;
  select c.streak into v_prev from public.daily_checkins c where c.phone = p_phone and c.day = v_today - 1;
  v_streak := coalesce(v_prev, 0) + 1;
  v_award := greatest(0, public._setting_int('points_per_checkin', 1))
           + case when v_streak % 7 = 0 then greatest(0, public._setting_int('streak_bonus', 5)) else 0 end;
  insert into public.daily_checkins (phone, day, streak, awarded)
  values (p_phone, v_today, v_streak, v_award)
  on conflict do nothing;
  if not found then
    return jsonb_build_object('already', true, 'streak', v_streak, 'awarded', 0);
  end if;
  if v_award > 0 then
    update public.members set points = points + v_award where phone = p_phone;
  end if;
  delete from public.daily_checkins where day < v_today - 30;
  return jsonb_build_object('already', false, 'streak', v_streak, 'awarded', v_award,
                            'bonus', v_streak % 7 = 0);
end;
$$;

-- ---------------------------------------------------------------------
-- 3. Monthly leaderboard (first names only)
-- ---------------------------------------------------------------------

-- Points earned this (Cairo) month by sharing: link opens + sign-ups + new numbers sent.
create or replace function public.leaderboard(p_governorate text default '')
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  with since as (
    select (date_trunc('month', now() at time zone 'Africa/Cairo') at time zone 'Africa/Cairo') as t
  ), per_contact as (
    select greatest(0, public._setting_int('points_per_contact', 1)) as n
  ), earned as (
    select o.sharer_phone as phone, sum(o.awarded) as pts
      from public.ad_opens o, since where o.created_at >= since.t group by 1
    union all
    select r.inviter_phone, sum(r.awarded)
      from public.referral_signups r, since where r.created_at >= since.t group by 1
    union all
    select substring(m.invited_by from '\((01[0-9]{9})\)$'), count(*) * (select n from per_contact)
      from public.members m, since
     where m.created_at >= since.t and m.invited_by ~ '\(01[0-9]{9}\)$'
     group by 1
  ), scores as (
    select e.phone, sum(e.pts)::integer as score
      from earned e
      join public.members m on m.phone = e.phone
     where m.pin_hash is not null
       and (m.banned_until is null or m.banned_until < now())
       and (coalesce(p_governorate, '') = '' or m.governorate = p_governorate)
     group by e.phone
    having sum(e.pts) > 0
  ), ranked as (
    select s.*, rank() over (order by s.score desc) as pos from scores s
  )
  select jsonb_build_object(
    'month_start', (select t from since),
    'prize', coalesce((select s.value #>> '{}' from public.settings s where s.key = 'leaderboard_prize'), ''),
    'top', coalesce((
      select jsonb_agg(jsonb_build_object(
               'rank', r.pos, 'score', r.score,
               'name', split_part(trim(m.name), ' ', 1), 'governorate', m.governorate,
               'avatar', m.avatar, 'me', r.phone = public._session_phone())
             order by r.pos, m.name)
        from ranked r join public.members m on m.phone = r.phone
       where r.pos <= 20), '[]'::jsonb),
    'me', (select jsonb_build_object('rank', r.pos, 'score', r.score)
             from ranked r where r.phone = public._session_phone()));
$$;

-- ---------------------------------------------------------------------
-- 4. Advertiser pages and follows
-- ---------------------------------------------------------------------

create table if not exists public.follows (
  follower_phone   text        not null,
  advertiser_phone text        not null,
  created_at       timestamptz not null default now(),
  primary key (follower_phone, advertiser_phone)
);
create index if not exists follows_advertiser_idx on public.follows (advertiser_phone);
alter table public.follows enable row level security;
drop policy if exists "follows: admin all" on public.follows;
create policy "follows: admin all" on public.follows
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- The feed now names the advertiser's public id, for their page (an added key only).
create or replace function public.ads_feed()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', a.id, 'url', a.url, 'link', a.link, 'media_type', a.media_type,
           'title', a.title, 'description', a.description, 'expires_at', a.expires_at,
           'advertiser', case when m.phone is null then null else jsonb_build_object(
             'id', m.id, 'name', m.name, 'avatar', m.avatar, 'governorate', m.governorate) end)
         order by a.sort_order, a.created_at desc), '[]'::jsonb)
    from public.ads a
    left join public.members m on m.phone = a.owner_phone
   where a.status = 'published' and (a.expires_at is null or a.expires_at > now());
$$;

-- Public page: no phone number, only what the advertiser already shows.
create or replace function public.advertiser_profile(p_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'id', m.id, 'name', m.name, 'avatar', m.avatar, 'governorate', m.governorate,
    'followers', (select count(*) from public.follows f where f.advertiser_phone = m.phone),
    'following', exists (select 1 from public.follows f
                          where f.advertiser_phone = m.phone and f.follower_phone = public._session_phone()),
    'ads', coalesce((select jsonb_agg(jsonb_build_object(
                        'id', a.id, 'url', a.url, 'media_type', a.media_type, 'title', a.title,
                        'description', a.description, 'link', a.link,
                        'views', coalesce((select s.views from public.ad_stats s where s.ad_id = a.id), 0))
                      order by a.created_at desc)
                      from public.ads a
                     where a.owner_phone = m.phone and a.status = 'published'
                       and (a.expires_at is null or a.expires_at > now())), '[]'::jsonb),
    'rewards', coalesce((select jsonb_agg(jsonb_build_object('id', w.id, 'title', w.title, 'points', w.points)
                                          order by w.created_at desc)
                           from public.rewards w where w.owner_phone = m.phone), '[]'::jsonb),
    'coupons', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'title', c.title,
                                                             'points_cost', c.points_cost, 'remaining', c.remaining)
                                          order by c.created_at desc)
                           from public.coupons c
                          where c.owner_phone = m.phone and c.status = 'published' and c.remaining > 0
                            and (c.expires_at is null or c.expires_at > now())), '[]'::jsonb))
    from public.members m
   where m.id = p_id and m.can_advertise;
$$;

create or replace function public.follow_advertiser(p_phone text, p_id uuid, p_follow boolean)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_adv text;
begin
  perform public._require_me(p_phone);
  select m.phone into v_adv from public.members m where m.id = p_id and m.can_advertise;
  if v_adv is null then
    raise exception 'المعلن ده مش موجود';
  end if;
  if v_adv = p_phone then
    raise exception 'مينفعش تتابع نفسك';
  end if;
  if p_follow then
    insert into public.follows (follower_phone, advertiser_phone) values (p_phone, v_adv) on conflict do nothing;
  else
    delete from public.follows where follower_phone = p_phone and advertiser_phone = v_adv;
  end if;
  return jsonb_build_object('following', p_follow,
                            'followers', (select count(*) from public.follows f where f.advertiser_phone = v_adv));
end;
$$;

create or replace function public._notify_followers(p_owner text, p_title text, p_body text, p_route text)
returns void
language sql
security definer
set search_path = public
as $$
  insert into public.user_notifications (phone, kind, title, body, data)
  select f.follower_phone, 'system', p_title, p_body, jsonb_build_object('route', p_route)
    from public.follows f where f.advertiser_phone = p_owner;
$$;

-- A new live ad from someone you follow (published right away, or approved later).
create or replace function public._ads_tell_followers()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name text;
begin
  if new.owner_phone is null or new.status <> 'published'
     or (tg_op = 'UPDATE' and old.status = 'published') then
    return new;
  end if;
  select m.name into v_name from public.members m where m.phone = new.owner_phone;
  perform public._notify_followers(new.owner_phone, 'عرض جديد من ' || coalesce(v_name, ''),
                                   '«' || new.title || '»', '/');
  return new;
end;
$$;

drop trigger if exists ads_tell_followers on public.ads;
create trigger ads_tell_followers
  after insert or update of status on public.ads
  for each row execute function public._ads_tell_followers();

create or replace function public._rewards_tell_followers()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name text;
begin
  if new.owner_phone is null then
    return new;
  end if;
  select m.name into v_name from public.members m where m.phone = new.owner_phone;
  perform public._notify_followers(new.owner_phone, 'جايزة جديدة من ' || coalesce(v_name, ''),
                                   '«' || new.title || '» بـ ' || new.points || ' نقطة', '/rewards');
  return new;
end;
$$;

drop trigger if exists rewards_tell_followers on public.rewards;
create trigger rewards_tell_followers
  after insert on public.rewards
  for each row execute function public._rewards_tell_followers();

-- ---------------------------------------------------------------------
-- 5. Coupons
-- ---------------------------------------------------------------------

create or replace function public.coupons_feed()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', c.id, 'title', c.title, 'description', c.description, 'points_cost', c.points_cost,
           'quantity', c.quantity, 'remaining', c.remaining, 'expires_at', c.expires_at,
           'mine', exists (select 1 from public.coupon_redemptions r
                            where r.coupon_id = c.id and r.phone = public._session_phone()),
           'advertiser', case when m.phone is null then null else jsonb_build_object(
             'id', m.id, 'name', m.name, 'avatar', m.avatar, 'governorate', m.governorate) end)
         order by c.created_at desc), '[]'::jsonb)
    from public.coupons c
    left join public.members m on m.phone = c.owner_phone
   where c.status = 'published' and (c.expires_at is null or c.expires_at > now());
$$;

-- Buy a coupon with points: once per member per coupon, while stock lasts.
create or replace function public.redeem_coupon(p_phone text, p_coupon_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_coupon public.coupons;
  v_points integer;
  v_code   text;
begin
  perform public._require_me(p_phone);
  select * into v_coupon from public.coupons c where c.id = p_coupon_id for update;
  if not found or v_coupon.status <> 'published'
     or (v_coupon.expires_at is not null and v_coupon.expires_at <= now()) then
    raise exception 'الكوبون ده مش متاح';
  end if;
  if v_coupon.owner_phone = p_phone then
    raise exception 'ده كوبونك إنت';
  end if;
  if exists (select 1 from public.coupon_redemptions r where r.coupon_id = p_coupon_id and r.phone = p_phone) then
    raise exception 'خدت الكوبون ده قبل كده، تلاقيه في كوبوناتي';
  end if;
  if v_coupon.remaining < 1 then
    raise exception 'الكوبونات خلصت';
  end if;
  select m.points into v_points from public.members m where m.phone = p_phone for update;
  if v_points < v_coupon.points_cost then
    raise exception 'نقاطك مش كفاية: محتاج % نقطة ومعاك %', v_coupon.points_cost, v_points;
  end if;
  v_code := public._prize_code();
  update public.members set points = points - v_coupon.points_cost where phone = p_phone;
  update public.coupons set remaining = remaining - 1 where id = p_coupon_id;
  insert into public.coupon_redemptions (coupon_id, phone, code, points)
  values (p_coupon_id, p_phone, v_code, v_coupon.points_cost);
  return jsonb_build_object('code', v_code, 'points', v_points - v_coupon.points_cost);
end;
$$;

create or replace function public.my_coupons(p_phone text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  perform public._require_me(p_phone);
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'code', r.code, 'created_at', r.created_at, 'used_at', r.used_at, 'points', r.points,
             'title', c.title, 'description', c.description, 'expires_at', c.expires_at,
             'advertiser', coalesce(m.name, ''))
           order by r.created_at desc)
      from public.coupon_redemptions r
      join public.coupons c on c.id = r.coupon_id
      left join public.members m on m.phone = c.owner_phone
     where r.phone = p_phone), '[]'::jsonb);
end;
$$;

-- Advertisers offer coupons (reviewed like their ads).
create or replace function public.advertiser_submit_coupon(
  p_phone text, p_title text, p_description text, p_points integer, p_quantity integer,
  p_expires_at timestamptz)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_status text := case when public._needs_approval() then 'pending' else 'published' end;
  v_id     uuid;
  v_name   text;
begin
  perform public._require_advertiser(p_phone);
  if coalesce(trim(p_title), '') = '' then
    raise exception 'اكتب عنوان للكوبون';
  end if;
  if coalesce(p_points, 0) not between 1 and 100000 or coalesce(p_quantity, 0) not between 1 and 100000 then
    raise exception 'راجع النقاط والعدد';
  end if;
  if p_expires_at is null or p_expires_at <= now() or p_expires_at > now() + interval '365 days' then
    raise exception 'اختار تاريخ انتهاء الكوبون (لحد سنة)';
  end if;
  insert into public.coupons (owner_phone, title, description, points_cost, quantity, remaining, expires_at, status)
  values (p_phone, left(trim(p_title), 120), left(trim(coalesce(p_description, '')), 2000), p_points,
          p_quantity, p_quantity, p_expires_at, v_status)
  returning id into v_id;
  select m.name into v_name from public.members m where m.phone = p_phone;
  insert into public.admin_notifications (title, body)
  values (case when v_status = 'pending' then 'كوبون مستني موافقتك' else 'كوبون جديد من معلن' end,
          v_name || ' (' || p_phone || '): ' || left(trim(p_title), 120));
  if v_status = 'published' then
    perform public._notify_followers(p_phone, 'كوبون جديد من ' || coalesce(v_name, ''),
                                     '«' || left(trim(p_title), 120) || '»', '/rewards/coupons');
  end if;
  return jsonb_build_object('id', v_id, 'status', v_status);
end;
$$;

create or replace function public.my_coupon_offers(p_phone text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  perform public._require_me(p_phone);
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', c.id, 'title', c.title, 'points_cost', c.points_cost, 'quantity', c.quantity,
             'remaining', c.remaining, 'status', c.status, 'review_note', c.review_note,
             'expires_at', c.expires_at,
             'redeemed', (select count(*) from public.coupon_redemptions r where r.coupon_id = c.id),
             'used', (select count(*) from public.coupon_redemptions r where r.coupon_id = c.id and r.used_at is not null))
           order by c.created_at desc)
      from public.coupons c where c.owner_phone = p_phone), '[]'::jsonb);
end;
$$;

-- The advertiser confirms a customer's code at the shop: valid once, for their own coupons.
create or replace function public.confirm_coupon_code(p_phone text, p_code text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_r     public.coupon_redemptions;
  v_title text;
  v_name  text;
begin
  perform public._require_advertiser(p_phone);
  select r.* into v_r
    from public.coupon_redemptions r join public.coupons c on c.id = r.coupon_id
   where r.code = upper(trim(coalesce(p_code, ''))) and c.owner_phone = p_phone
   for update of r;
  if not found then
    raise exception 'الكود ده مش صحيح أو مش لكوبوناتك';
  end if;
  if v_r.used_at is not null then
    raise exception 'الكود ده اتستخدم قبل كده (%)',
      to_char(v_r.used_at at time zone 'Africa/Cairo', 'YYYY-MM-DD HH24:MI');
  end if;
  update public.coupon_redemptions set used_at = now() where id = v_r.id;
  select c.title into v_title from public.coupons c where c.id = v_r.coupon_id;
  select m.name into v_name from public.members m where m.phone = v_r.phone;
  perform public._notify(v_r.phone, 'system', 'استخدمت كوبونك ✓', '«' || v_title || '»',
                         jsonb_build_object('route', '/rewards/coupons'));
  return jsonb_build_object('ok', true, 'title', v_title, 'member', split_part(trim(coalesce(v_name, '')), ' ', 1));
end;
$$;

-- Tell the advertiser when the admin decides on a coupon; tell followers when it goes live.
create or replace function public._notify_coupon_review()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name text;
begin
  if new.owner_phone is null or new.status is not distinct from old.status then
    return new;
  end if;
  if new.status = 'published' and old.status = 'pending' then
    perform public._notify(new.owner_phone, 'system', 'اتنشر الكوبون ✓', '«' || new.title || '»',
                           jsonb_build_object('route', '/rewards/coupons'));
    select m.name into v_name from public.members m where m.phone = new.owner_phone;
    perform public._notify_followers(new.owner_phone, 'كوبون جديد من ' || coalesce(v_name, ''),
                                     '«' || new.title || '»', '/rewards/coupons');
  elsif new.status = 'rejected' then
    perform public._notify(new.owner_phone, 'system', 'الكوبون اترفض',
      '«' || new.title || '»' || coalesce(': ' || nullif(new.review_note, ''), ''), jsonb_build_object('route', '/tree'));
  end if;
  return new;
end;
$$;

drop trigger if exists coupons_notify_review on public.coupons;
create trigger coupons_notify_review
  after update of status on public.coupons
  for each row execute function public._notify_coupon_review();

-- ---------------------------------------------------------------------
-- 6. Fraud signals (admin)
-- ---------------------------------------------------------------------

create or replace function public.admin_fraud_signals()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'لا تملك صلاحية تنفيذ هذه العملية';
  end if;
  return jsonb_build_object(
    -- Several sign-ups from one network for the same inviter in a week.
    'same_network_signups', coalesce((
      select jsonb_agg(x order by x.count desc) from (
        select r.inviter_phone as phone, m.name, count(*) as count, max(r.created_at) as last_at
          from public.referral_signups r left join public.members m on m.phone = r.inviter_phone
         where r.created_at > now() - interval '7 days'
         group by r.inviter_phone, r.ip_hash, m.name
        having count(*) >= 3
         limit 50) x), '[]'::jsonb),
    -- Many numbers sent, almost none of them ever made an account.
    'unanswered_contacts', coalesce((
      select jsonb_agg(x order by x.sent desc) from (
        select s.phone, m.name, s.sent, s.registered
          from (select substring(c.invited_by from '\((01[0-9]{9})\)$') as phone,
                       count(*) as sent, count(*) filter (where c.pin_hash is not null) as registered
                  from public.members c
                 where c.invited_by ~ '\(01[0-9]{9}\)$'
                 group by 1) s
          left join public.members m on m.phone = s.phone
         where s.sent >= 30 and s.registered * 100 < s.sent * 3
         limit 50) x), '[]'::jsonb),
    -- At the daily points cap on 3 or more of the last 7 days.
    'capped_often', coalesce((
      select jsonb_agg(x order by x.days desc) from (
        select d.phone, m.name, count(*) as days
          from (select o.sharer_phone as phone, (o.created_at at time zone 'Africa/Cairo')::date as day,
                       sum(o.awarded) as pts
                  from public.ad_opens o where o.created_at > now() - interval '7 days' group by 1, 2
                union all
                select r.inviter_phone, (r.created_at at time zone 'Africa/Cairo')::date, sum(r.awarded)
                  from public.referral_signups r where r.created_at > now() - interval '7 days' group by 1, 2) d
          left join public.members m on m.phone = d.phone
         group by d.phone, m.name
        having count(*) filter (where d.pts >= public._setting_int('daily_points_cap', 20)) >= 3
         limit 50) x), '[]'::jsonb),
    -- One network behind many new accounts.
    'busy_networks', coalesce((
      select jsonb_agg(x order by x.accounts desc) from (
        select left(r.ip_hash, 8) as network, count(distinct r.new_phone) as accounts,
               jsonb_agg(distinct r.inviter_phone) as inviters
          from public.referral_signups r
         where r.created_at > now() - interval '7 days'
         group by r.ip_hash
        having count(distinct r.new_phone) >= 5
         limit 50) x), '[]'::jsonb));
end;
$$;

-- ---------------------------------------------------------------------
-- 7. Realtime and privileges
-- ---------------------------------------------------------------------

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables
                      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'coupons') then
    alter publication supabase_realtime add table public.coupons;
  end if;
end $$;

revoke execute on function
  public._prize_code(),
  public._cairo_today(),
  public.member_submit_reward(text, text, text, integer, integer, integer, integer, boolean, text, text, text),
  public._approve_reward_request(uuid),
  public.my_reward_results(text),
  public.prize_contact(uuid),
  public.daily_checkin(text),
  public.leaderboard(text),
  public.ads_feed(),
  public.advertiser_profile(uuid),
  public.follow_advertiser(text, uuid, boolean),
  public._notify_followers(text, text, text, text),
  public._ads_tell_followers(),
  public._rewards_tell_followers(),
  public.coupons_feed(),
  public.redeem_coupon(text, uuid),
  public.my_coupons(text),
  public.advertiser_submit_coupon(text, text, text, integer, integer, timestamptz),
  public.my_coupon_offers(text),
  public.confirm_coupon_code(text, text),
  public._notify_coupon_review(),
  public.admin_fraud_signals()
from public, anon, authenticated;

grant execute on function
  public.member_submit_reward(text, text, text, integer, integer, integer, integer, boolean, text, text, text),
  public.my_reward_results(text),
  public.prize_contact(uuid),
  public.daily_checkin(text),
  public.leaderboard(text),
  public.ads_feed(),
  public.advertiser_profile(uuid),
  public.follow_advertiser(text, uuid, boolean),
  public.coupons_feed(),
  public.redeem_coupon(text, uuid),
  public.my_coupons(text),
  public.advertiser_submit_coupon(text, text, text, integer, integer, timestamptz),
  public.my_coupon_offers(text),
  public.confirm_coupon_code(text, text)
to anon, authenticated;

grant execute on function public.admin_fraud_signals() to authenticated;

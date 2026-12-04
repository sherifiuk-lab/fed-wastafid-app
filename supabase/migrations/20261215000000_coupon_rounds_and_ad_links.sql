-- =====================================================================
-- Migration 16: coupon rounds, safe coupon deletion, rewards/coupons linked to an ad.
--   1. Coupons have rounds: a «جولة جديدة» (admin) starts the same coupon again once every
--      buyer of the current round is marked «تم التسليم». A member can buy once per round.
--   2. admin_coupon_stats(): real bought/delivered counts per coupon (current round).
--      admin_delete_coupon(): only when every buyer got their coupon.
--   3. A reward or a coupon can be linked to an ad (ad_id). ads_feed_v4() returns the links so
--      the home page shows a button to the prize / coupon instead of the opens counter.
-- Nothing is renamed or removed (HANDOFF §0 rule 6).
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Rounds
-- ---------------------------------------------------------------------

alter table public.coupons            add column if not exists round integer not null default 1;
alter table public.coupon_redemptions add column if not exists round integer not null default 1;

alter table public.coupon_redemptions drop constraint if exists coupon_redemptions_once;
alter table public.coupon_redemptions drop constraint if exists coupon_redemptions_round_once;
alter table public.coupon_redemptions
  add constraint coupon_redemptions_round_once unique (coupon_id, phone, round);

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
                            where r.coupon_id = c.id and r.round = c.round
                              and r.phone = public._session_phone()),
           'advertiser', case when m.phone is null then null else jsonb_build_object(
             'id', m.id, 'name', m.name, 'avatar', m.avatar, 'governorate', m.governorate) end)
         order by c.created_at desc), '[]'::jsonb)
    from public.coupons c
    left join public.members m on m.phone = c.owner_phone
   where c.status = 'published' and (c.expires_at is null or c.expires_at > now());
$$;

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
  if exists (select 1 from public.coupon_redemptions r
              where r.coupon_id = p_coupon_id and r.phone = p_phone and r.round = v_coupon.round) then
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
  insert into public.coupon_redemptions (coupon_id, phone, code, points, round)
  values (p_coupon_id, p_phone, v_code, v_coupon.points_cost, v_coupon.round);
  return jsonb_build_object('code', v_code, 'points', v_points - v_coupon.points_cost);
end;
$$;

-- Buyers of the current round only (older rounds are all delivered).
create or replace function public.my_coupon_buyers(p_phone text, p_coupon_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  perform public._require_me(p_phone);
  if not exists (select 1 from public.coupons c where c.id = p_coupon_id and c.owner_phone = p_phone) then
    raise exception 'الكوبون ده مش بتاعك';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', r.id, 'name', coalesce(m.name, ''), 'phone_end', right(r.phone, 4),
             'code', r.code, 'created_at', r.created_at, 'used_at', r.used_at)
           order by r.created_at desc)
      from public.coupon_redemptions r
      join public.coupons c on c.id = r.coupon_id and c.round = r.round
      left join public.members m on m.phone = r.phone
     where r.coupon_id = p_coupon_id), '[]'::jsonb);
end;
$$;

-- ---------------------------------------------------------------------
-- 2. Admin: real counts, a new round, a safe delete
-- ---------------------------------------------------------------------

-- One row per coupon: buyers of the current round and how many were handed over.
create or replace function public.admin_coupon_stats()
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
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', c.id, 'round', c.round,
             'bought', (select count(*) from public.coupon_redemptions r
                         where r.coupon_id = c.id and r.round = c.round),
             'delivered', (select count(*) from public.coupon_redemptions r
                            where r.coupon_id = c.id and r.round = c.round and r.used_at is not null),
             'pending_all', (select count(*) from public.coupon_redemptions r
                              where r.coupon_id = c.id and r.used_at is null)))
      from public.coupons c), '[]'::jsonb);
end;
$$;

-- «جولة جديدة»: only when somebody bought and every buyer got their coupon.
create or replace function public.admin_coupon_new_round(p_id uuid, p_quantity integer, p_expires_at timestamptz)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_c public.coupons;
begin
  if not public.is_admin() then
    raise exception 'لا تملك صلاحية تنفيذ هذه العملية';
  end if;
  select * into v_c from public.coupons c where c.id = p_id for update;
  if not found then
    raise exception 'الكوبون مش موجود';
  end if;
  if not exists (select 1 from public.coupon_redemptions r where r.coupon_id = p_id and r.round = v_c.round) then
    raise exception 'محدش اشترى الكوبون ده لسه';
  end if;
  if exists (select 1 from public.coupon_redemptions r where r.coupon_id = p_id and r.used_at is null) then
    raise exception 'لسه فيه مشترين ما اتسلّمش لهم';
  end if;
  if coalesce(p_quantity, 0) not between 1 and 100000 then
    raise exception 'راجع العدد';
  end if;
  if p_expires_at is null or p_expires_at <= now() then
    raise exception 'اختار تاريخ انتهاء في المستقبل';
  end if;
  update public.coupons
     set round = round + 1, quantity = p_quantity, remaining = p_quantity,
         expires_at = p_expires_at, status = 'published'
   where id = p_id;
  return jsonb_build_object('ok', true, 'round', v_c.round + 1);
end;
$$;

-- Delete a coupon only when nobody is still waiting for theirs.
create or replace function public.admin_delete_coupon(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'لا تملك صلاحية تنفيذ هذه العملية';
  end if;
  if exists (select 1 from public.coupon_redemptions r where r.coupon_id = p_id and r.used_at is null) then
    raise exception 'لسه فيه مشترين ما اتسلّمش لهم';
  end if;
  delete from public.coupons where id = p_id;
  return jsonb_build_object('ok', true);
end;
$$;

-- ---------------------------------------------------------------------
-- 3. Link a reward / coupon to an ad
-- ---------------------------------------------------------------------

alter table public.coupons         add column if not exists ad_id uuid references public.ads (id) on delete set null;
alter table public.rewards         add column if not exists ad_id uuid references public.ads (id) on delete set null;
alter table public.reward_requests add column if not exists ad_id uuid references public.ads (id) on delete set null;
create index if not exists coupons_ad_idx on public.coupons (ad_id) where ad_id is not null;
create index if not exists rewards_ad_idx on public.rewards (ad_id) where ad_id is not null;

-- An approved request hands its link to the real reward.
create or replace function public._reward_request_link_ad()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.reward_id is not null and new.ad_id is not null then
    update public.rewards set ad_id = new.ad_id where id = new.reward_id;
  end if;
  return new;
end;
$$;
drop trigger if exists reward_requests_link_ad on public.reward_requests;
create trigger reward_requests_link_ad
  after update of reward_id, ad_id on public.reward_requests
  for each row execute function public._reward_request_link_ad();

-- The ad must be the member's own.
create or replace function public._require_own_ad(p_phone text, p_ad_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_ad_id is not null
     and not exists (select 1 from public.ads a where a.id = p_ad_id and a.owner_phone = p_phone) then
    raise exception 'الإعلان ده مش بتاعك';
  end if;
end;
$$;

create or replace function public.advertiser_submit_coupon_v2(
  p_phone text, p_title text, p_description text, p_points integer, p_quantity integer,
  p_expires_at timestamptz, p_ad_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_result jsonb;
begin
  perform public._require_me(p_phone);
  perform public._require_own_ad(p_phone, p_ad_id);
  v_result := public.advertiser_submit_coupon(p_phone, p_title, p_description, p_points, p_quantity, p_expires_at);
  update public.coupons set ad_id = p_ad_id where id = (v_result ->> 'id')::uuid;
  return v_result;
end;
$$;

create or replace function public.member_submit_reward_v2(
  p_phone text, p_title text, p_description text, p_points integer, p_min integer,
  p_winners integer, p_countdown integer, p_deduct boolean, p_codes text, p_link text,
  p_email text, p_ad_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_result jsonb;
begin
  perform public._require_me(p_phone);
  perform public._require_own_ad(p_phone, p_ad_id);
  v_result := public.member_submit_reward(p_phone, p_title, p_description, p_points, p_min, p_winners,
                                          p_countdown, p_deduct, p_codes, p_link, p_email);
  update public.reward_requests set ad_id = p_ad_id where id = (v_result ->> 'id')::uuid;
  return v_result;
end;
$$;

-- The feed with the prize / coupon each ad leads to.
create or replace function public.ads_feed_v4()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'ads', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', a.id, 'url', a.url, 'link', a.link, 'media_type', a.media_type,
               'title', a.title, 'description', a.description, 'expires_at', a.expires_at,
               'created_at', a.created_at, 'category_id', a.category_id,
               'governorate', a.governorate,
               'reward_id', (select w.id from public.rewards w where w.ad_id = a.id
                              order by w.created_at desc limit 1),
               'coupon_id', (select c.id from public.coupons c
                              where c.ad_id = a.id and c.status = 'published'
                                and (c.expires_at is null or c.expires_at > now())
                              order by c.created_at desc limit 1),
               'advertiser', case when m.phone is null then null else jsonb_build_object(
                 'id', m.id, 'name', m.name, 'governorate', m.governorate,
                 'has_avatar', m.avatar <> '') end)
             order by a.sort_order, a.created_at desc)
        from public.ads a
        left join public.members m on m.phone = a.owner_phone
       where a.status = 'published' and (a.expires_at is null or a.expires_at > now())), '[]'::jsonb),
    'categories', coalesce((
      select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'color', c.color)
                       order by c.sort_order, c.created_at)
        from public.ad_categories c where c.status = 'active'), '[]'::jsonb));
$$;

-- ---------------------------------------------------------------------
-- 4. Privileges
-- ---------------------------------------------------------------------

revoke execute on function
  public.admin_coupon_stats(),
  public.admin_coupon_new_round(uuid, integer, timestamptz),
  public.admin_delete_coupon(uuid),
  public._reward_request_link_ad(),
  public._require_own_ad(text, uuid),
  public.advertiser_submit_coupon_v2(text, text, text, integer, integer, timestamptz, uuid),
  public.member_submit_reward_v2(text, text, text, integer, integer, integer, integer, boolean, text, text, text, uuid),
  public.ads_feed_v4()
from public, anon, authenticated;

grant execute on function
  public.advertiser_submit_coupon_v2(text, text, text, integer, integer, timestamptz, uuid),
  public.member_submit_reward_v2(text, text, text, integer, integer, integer, integer, boolean, text, text, text, uuid),
  public.ads_feed_v4()
to anon, authenticated;

grant execute on function
  public.admin_coupon_stats(),
  public.admin_coupon_new_round(uuid, integer, timestamptz),
  public.admin_delete_coupon(uuid)
to authenticated;

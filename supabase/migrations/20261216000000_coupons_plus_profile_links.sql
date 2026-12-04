-- =====================================================================
-- Migration 17: coupons plus, profile links, advertiser promo notices.
--   1. Coupons: a governorate (like ads), a daily purchase limit per member (a setting),
--      a thumbs rating after delivery, «my coupons» with ids and ratings, and reports
--      (bought / delivered / average delivery time / ratings) for advertisers and the admin.
--   2. Profile: a contact WhatsApp number, up to 4 external links, hide the numbers
--      (advertisers). The public advertiser page shows the links and the contact number.
--   3. admin_broadcast_v2(): the same notice to everyone, optionally promoting one advertiser
--      (name, governorate, follow / coupons / prizes / external link buttons in the notice).
-- Nothing is renamed or removed (HANDOFF §0 rule 6).
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Coupons
-- ---------------------------------------------------------------------

alter table public.coupons add column if not exists governorate text not null default '';
alter table public.coupons drop constraint if exists coupons_governorate_len;
alter table public.coupons add constraint coupons_governorate_len check (char_length(governorate) <= 40);

alter table public.coupon_redemptions add column if not exists rating smallint;
alter table public.coupon_redemptions add column if not exists rated_at timestamptz;
alter table public.coupon_redemptions drop constraint if exists coupon_redemptions_rating_check;
alter table public.coupon_redemptions
  add constraint coupon_redemptions_rating_check check (rating is null or rating in (-1, 1));

insert into public.settings (key, value)
values ('coupon_daily_limit', '5'::jsonb)
on conflict (key) do nothing;

-- Same as before, plus: only in the coupon's governorate, and a daily limit per member.
create or replace function public.redeem_coupon(p_phone text, p_coupon_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_coupon public.coupons;
  v_points integer;
  v_gov    text;
  v_code   text;
  v_limit  integer := public._setting_int('coupon_daily_limit', 5);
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
  select m.governorate into v_gov from public.members m where m.phone = p_phone;
  if v_coupon.governorate <> '' and v_coupon.governorate <> coalesce(v_gov, '') then
    raise exception 'الكوبون ده متاح في % بس', v_coupon.governorate;
  end if;
  if exists (select 1 from public.coupon_redemptions r
              where r.coupon_id = p_coupon_id and r.phone = p_phone and r.round = v_coupon.round) then
    raise exception 'خدت الكوبون ده قبل كده، تلاقيه في كوبوناتي';
  end if;
  if v_limit > 0 and (select count(*) from public.coupon_redemptions r
                       where r.phone = p_phone and r.created_at > now() - interval '24 hours') >= v_limit then
    raise exception 'وصلت للحد الأقصى النهارده (% كوبونات في اليوم)، جرّب بكرة', v_limit;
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

-- The public feed, now with the governorate and the advertiser's id kept as before.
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
           'governorate', c.governorate, 'created_at', c.created_at,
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

-- My coupons with the redemption id, delivery time and my rating (my_coupons() stays).
create or replace function public.my_coupons_v2(p_phone text)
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
             'id', r.id, 'code', r.code, 'created_at', r.created_at, 'used_at', r.used_at,
             'points', r.points, 'rating', r.rating,
             'title', c.title, 'description', c.description, 'expires_at', c.expires_at,
             'advertiser', coalesce(m.name, ''))
           order by r.created_at desc)
      from public.coupon_redemptions r
      join public.coupons c on c.id = r.coupon_id
      left join public.members m on m.phone = c.owner_phone
     where r.phone = p_phone), '[]'::jsonb);
end;
$$;

-- «تمام» / «مش تمام» after the coupon was handed over: once per coupon.
create or replace function public.rate_coupon(p_phone text, p_redemption_id uuid, p_good boolean)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_r public.coupon_redemptions;
begin
  perform public._require_me(p_phone);
  select * into v_r from public.coupon_redemptions r
   where r.id = p_redemption_id and r.phone = p_phone for update;
  if not found then
    raise exception 'الكوبون ده مش بتاعك';
  end if;
  if v_r.used_at is null then
    raise exception 'قيّم الكوبون بعد ما يتسلّم';
  end if;
  if v_r.rating is not null then
    raise exception 'قيّمت الكوبون ده قبل كده';
  end if;
  update public.coupon_redemptions
     set rating = case when p_good then 1 else -1 end, rated_at = now()
   where id = p_redemption_id;
  return jsonb_build_object('ok', true);
end;
$$;

-- Buyers now carry their rating.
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
             'code', r.code, 'created_at', r.created_at, 'used_at', r.used_at, 'rating', r.rating)
           order by r.created_at desc)
      from public.coupon_redemptions r
      join public.coupons c on c.id = r.coupon_id and c.round = r.round
      left join public.members m on m.phone = r.phone
     where r.coupon_id = p_coupon_id), '[]'::jsonb);
end;
$$;

-- The advertiser's report: per coupon, all rounds together.
create or replace function public.my_coupon_report(p_phone text)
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
             'id', c.id, 'title', c.title, 'round', c.round,
             'bought', (select count(*) from public.coupon_redemptions r where r.coupon_id = c.id),
             'delivered', (select count(*) from public.coupon_redemptions r
                            where r.coupon_id = c.id and r.used_at is not null),
             'avg_minutes', (select round(avg(extract(epoch from (r.used_at - r.created_at)) / 60))
                               from public.coupon_redemptions r
                              where r.coupon_id = c.id and r.used_at is not null),
             'good', (select count(*) from public.coupon_redemptions r where r.coupon_id = c.id and r.rating = 1),
             'bad', (select count(*) from public.coupon_redemptions r where r.coupon_id = c.id and r.rating = -1))
           order by c.created_at desc)
      from public.coupons c where c.owner_phone = p_phone), '[]'::jsonb);
end;
$$;

-- The admin's numbers gain ratings and the average delivery time (same keys as before).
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
                              where r.coupon_id = c.id and r.used_at is null),
             'avg_minutes', (select round(avg(extract(epoch from (r.used_at - r.created_at)) / 60))
                               from public.coupon_redemptions r
                              where r.coupon_id = c.id and r.used_at is not null),
             'good', (select count(*) from public.coupon_redemptions r where r.coupon_id = c.id and r.rating = 1),
             'bad', (select count(*) from public.coupon_redemptions r where r.coupon_id = c.id and r.rating = -1)))
      from public.coupons c), '[]'::jsonb);
end;
$$;

create or replace function public.advertiser_submit_coupon_v3(
  p_phone text, p_title text, p_description text, p_points integer, p_quantity integer,
  p_expires_at timestamptz, p_ad_id uuid, p_governorate text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_result jsonb;
begin
  v_result := public.advertiser_submit_coupon_v2(p_phone, p_title, p_description, p_points, p_quantity,
                                                 p_expires_at, p_ad_id);
  update public.coupons set governorate = left(trim(coalesce(p_governorate, '')), 40)
   where id = (v_result ->> 'id')::uuid;
  return v_result;
end;
$$;

-- ---------------------------------------------------------------------
-- 2. Profile: contact number, links, hidden numbers
-- ---------------------------------------------------------------------

alter table public.members add column if not exists contact_whatsapp text not null default '';
alter table public.members add column if not exists hide_phone boolean not null default false;
alter table public.members add column if not exists links jsonb not null default '[]'::jsonb;

-- Cleans a list of links: https only, at most 4, no duplicates.
create or replace function public._clean_links(p_links jsonb)
returns jsonb
language plpgsql
immutable
set search_path = public
as $$
declare
  v_out jsonb := '[]'::jsonb;
  v_url text;
begin
  if p_links is null or jsonb_typeof(p_links) <> 'array' then
    return v_out;
  end if;
  for v_url in select trim(x) from jsonb_array_elements_text(p_links) x loop
    if v_url = '' then
      continue;
    end if;
    if char_length(v_url) > 300 or v_url !~* '^https?://[^\s]+$' then
      raise exception 'الرابط لازم يبدأ بـ https:// (%)', left(v_url, 40);
    end if;
    if not v_out ? v_url then
      v_out := v_out || to_jsonb(v_url);
    end if;
    if jsonb_array_length(v_out) >= 4 then
      exit;
    end if;
  end loop;
  return v_out;
end;
$$;

create or replace function public.update_my_profile_v2(
  p_phone text, p_name text, p_governorate text, p_contact_whatsapp text, p_hide_phone boolean,
  p_links jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_contact text := regexp_replace(coalesce(p_contact_whatsapp, ''), '[^0-9+]', '', 'g');
begin
  perform public._require_me(p_phone);
  if coalesce(trim(p_name), '') = '' then
    raise exception 'اكتب اسمك';
  end if;
  if v_contact like '+20%' then
    v_contact := '0' || substr(v_contact, 4);
  end if;
  if v_contact <> '' and v_contact !~ '^01[0125][0-9]{8}$' then
    raise exception 'رقم الواتساب مش صحيح (زي 01012345678)';
  end if;
  update public.members
     set name = left(trim(p_name), 80),
         governorate = left(trim(coalesce(p_governorate, '')), 40),
         contact_whatsapp = v_contact,
         hide_phone = coalesce(p_hide_phone, false) and can_advertise,
         links = public._clean_links(p_links)
   where phone = p_phone;
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.my_profile(p_phone text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  perform public._require_me(p_phone);
  return (select jsonb_build_object('contact_whatsapp', m.contact_whatsapp,
                                    'hide_phone', m.hide_phone, 'links', m.links)
            from public.members m where m.phone = p_phone);
end;
$$;

-- Public advertiser page: adds the links and the contact number (unless hidden).
create or replace function public.advertiser_profile_v2(p_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select public.advertiser_profile(p_id) || jsonb_build_object(
           'links', m.links,
           'contact_whatsapp', case when m.hide_phone then '' else m.contact_whatsapp end)
    from public.members m
   where m.id = p_id and m.can_advertise;
$$;

-- ---------------------------------------------------------------------
-- 3. A notice that promotes an advertiser
-- ---------------------------------------------------------------------

create or replace function public.admin_broadcast_v2(p_title text, p_body text, p_advertiser_id uuid default null)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_title text := left(trim(coalesce(p_title, '')), 80);
  v_body  text := left(trim(coalesce(p_body, '')), 300);
  v_adv   public.members;
  v_data  jsonb := jsonb_build_object('route', '/notifications');
  v_count integer;
begin
  if not public.is_admin() then
    raise exception 'لا تملك صلاحية تنفيذ هذه العملية';
  end if;
  if v_title = '' then
    raise exception 'اكتب عنوان للإشعار';
  end if;
  if p_advertiser_id is not null then
    select * into v_adv from public.members m where m.id = p_advertiser_id and m.can_advertise;
    if not found then
      raise exception 'المعلن ده مش موجود';
    end if;
    v_data := v_data || jsonb_build_object('promo', jsonb_build_object(
      'id', v_adv.id, 'name', v_adv.name, 'governorate', v_adv.governorate,
      'coupons', exists (select 1 from public.coupons c
                          where c.owner_phone = v_adv.phone and c.status = 'published' and c.remaining > 0
                            and (c.expires_at is null or c.expires_at > now())),
      'rewards', exists (select 1 from public.rewards w where w.owner_phone = v_adv.phone),
      'link', coalesce(v_adv.links ->> 0, '')));
  end if;
  insert into public.user_notifications (phone, kind, title, body, data, push_at)
  select w.phone, 'system', v_title, v_body, v_data, now() + public._wave_delay(w.n, w.total)
    from public._wave_members(null) w
   where v_adv.phone is null or w.phone <> v_adv.phone;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- ---------------------------------------------------------------------
-- 4. Privileges
-- ---------------------------------------------------------------------

revoke execute on function
  public._clean_links(jsonb),
  public.my_coupons_v2(text),
  public.rate_coupon(text, uuid, boolean),
  public.my_coupon_report(text),
  public.advertiser_submit_coupon_v3(text, text, text, integer, integer, timestamptz, uuid, text),
  public.update_my_profile_v2(text, text, text, text, boolean, jsonb),
  public.my_profile(text),
  public.advertiser_profile_v2(uuid),
  public.admin_broadcast_v2(text, text, uuid)
from public, anon, authenticated;

grant execute on function
  public.my_coupons_v2(text),
  public.rate_coupon(text, uuid, boolean),
  public.my_coupon_report(text),
  public.advertiser_submit_coupon_v3(text, text, text, integer, integer, timestamptz, uuid, text),
  public.update_my_profile_v2(text, text, text, text, boolean, jsonb),
  public.my_profile(text),
  public.advertiser_profile_v2(uuid)
to anon, authenticated;

grant execute on function public.admin_broadcast_v2(text, text, uuid) to authenticated;

-- =====================================================================
-- Ad categories, governorate targeting, «أعلن معانا» requests, coupon delivery
-- (owner's request, 2026-12). Idempotent.
--
--   1. ad_categories: fixed categories (شركات، مطاعم، تجار، دراما، تسويق، مشاهير), each with
--      a colour. The admin adds more; an advertiser may suggest one with an ad, and it shows
--      once the admin publishes that ad.
--   2. ads.category_id and ads.governorate ('' = all of Egypt). advertiser_save_ad_v2() saves
--      them (advertiser_save_ad() stays for old apps); ads_feed_v3() returns them with the
--      categories, so the home page builds its tabs from one request.
--   3. advertiser_requests: a member asks to become an advertiser (name, contact number,
--      category). The admin approves (the member becomes an advertiser) or rejects; the member
--      is told either way.
--   4. Coupons: their own permission (members.can_create_coupons, on by default for every
--      advertiser, the admin can take it away), the advertiser sees who bought their coupons,
--      and the admin or the advertiser marks a code «تم التسليم».
-- Nothing is renamed or removed (HANDOFF §0 rule 6).
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Categories
-- ---------------------------------------------------------------------

create table if not exists public.ad_categories (
  id         uuid        primary key default gen_random_uuid(),
  name       text        not null,
  color      text        not null default '#4f46e5',
  sort_order integer     not null default 0,
  status     text        not null default 'active',
  created_by text,                                    -- null = the admin
  created_at timestamptz not null default now(),
  constraint ad_categories_status_check check (status in ('active', 'pending')),
  constraint ad_categories_name_len check (char_length(trim(name)) between 2 and 30),
  constraint ad_categories_color_check check (color ~ '^#[0-9a-f]{6}$')
);
create unique index if not exists ad_categories_name_key on public.ad_categories (lower(trim(name)));

alter table public.ad_categories enable row level security;
drop policy if exists "ad_categories: admin all" on public.ad_categories;
create policy "ad_categories: admin all" on public.ad_categories
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists "ad_categories: public read" on public.ad_categories;
create policy "ad_categories: public read" on public.ad_categories
  for select to anon, authenticated using (status = 'active');

insert into public.ad_categories (name, color, sort_order)
select v.name, v.color, v.sort_order
  from (values ('شركات', '#2563eb', 1), ('مطاعم', '#c2410c', 2), ('تجار', '#0f766e', 3),
               ('دراما', '#9333ea', 4), ('تسويق', '#db2777', 5), ('مشاهير', '#b45309', 6))
       as v (name, color, sort_order)
 where not exists (select 1 from public.ad_categories c where lower(trim(c.name)) = v.name);

-- The colour of the n-th added category (after the six fixed ones).
create or replace function public._category_color(p_n bigint)
returns text
language sql
immutable
set search_path = public
as $$
  select (array['#4f46e5', '#0e7490', '#dc2626', '#4d7c0f', '#7c3aed', '#be185d', '#047857',
                '#a21caf'])[1 + (greatest(p_n, 0) % 8)::int];
$$;

-- The category for an ad or a request: an existing one, or a new name (found by name first).
-- Admin-made categories are active at once; a member's waits for the admin (pending).
create or replace function public._category_for(p_phone text, p_category_id uuid, p_new text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name text := regexp_replace(trim(coalesce(p_new, '')), '\s+', ' ', 'g');
  v_id   uuid;
begin
  if v_name <> '' then
    if char_length(v_name) not between 2 and 30 then
      raise exception 'اسم الفئة من 2 لـ 30 حرف';
    end if;
    select c.id into v_id from public.ad_categories c where lower(trim(c.name)) = lower(v_name);
    if found then
      return v_id;
    end if;
    if p_phone is not null and (select count(*) from public.ad_categories c
                                 where c.created_by = p_phone and c.status = 'pending') >= 3 then
      raise exception 'عندك فئات جديدة كتير مستنية الموافقة';
    end if;
    insert into public.ad_categories (name, color, sort_order, status, created_by)
    values (v_name, public._category_color((select count(*) from public.ad_categories) - 6),
            coalesce((select max(c.sort_order) + 1 from public.ad_categories c), 1),
            case when p_phone is null then 'active' else 'pending' end, p_phone)
    returning id into v_id;
    return v_id;
  end if;
  if p_category_id is null then
    return null;
  end if;
  if not exists (select 1 from public.ad_categories c
                  where c.id = p_category_id
                    and (c.status = 'active' or c.created_by is not distinct from p_phone)) then
    raise exception 'الفئة دي مش موجودة';
  end if;
  return p_category_id;
end;
$$;

-- ---------------------------------------------------------------------
-- 2. Category and governorate on ads
-- ---------------------------------------------------------------------

alter table public.ads add column if not exists category_id uuid
  references public.ad_categories (id) on delete set null;
alter table public.ads add column if not exists governorate text not null default '';
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'ads_governorate_len') then
    alter table public.ads add constraint ads_governorate_len check (char_length(governorate) <= 40);
  end if;
end $$;
create index if not exists ads_category_idx on public.ads (category_id);

-- A suggested category goes live with the first published ad that uses it.
create or replace function public._ads_activate_category()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.status = 'published' and new.category_id is not null then
    update public.ad_categories set status = 'active'
     where id = new.category_id and status = 'pending';
  end if;
  return null;
end;
$$;
drop trigger if exists ads_activate_category on public.ads;
create trigger ads_activate_category
  after insert or update of status, category_id on public.ads
  for each row execute function public._ads_activate_category();

-- advertiser_save_ad() plus the category (an existing one or a new name) and governorate.
create or replace function public.advertiser_save_ad_v2(
  p_phone text, p_id uuid, p_url text, p_media_type text, p_title text, p_description text,
  p_link text, p_expires_at timestamptz, p_category_id uuid, p_new_category text,
  p_governorate text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_result jsonb;
  v_cat    uuid;
begin
  perform public._require_advertiser(p_phone);
  v_cat := public._category_for(p_phone, p_category_id, p_new_category);
  v_result := public.advertiser_save_ad(p_phone, p_id, p_url, p_media_type, p_title, p_description,
                                        p_link, p_expires_at);
  update public.ads
     set category_id = v_cat, governorate = left(trim(coalesce(p_governorate, '')), 40)
   where id = (v_result ->> 'id')::uuid;
  return v_result;
end;
$$;

-- The advertiser's ads, now with their category and governorate (my_ads() stays as it is).
create or replace function public.my_ads_v2(p_phone text)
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
             'id', a.id, 'url', a.url, 'link', a.link, 'media_type', a.media_type, 'title', a.title,
             'description', a.description, 'expires_at', a.expires_at, 'status', a.status,
             'review_note', a.review_note, 'created_at', a.created_at,
             'category_id', a.category_id, 'category_name', coalesce(c.name, ''),
             'governorate', a.governorate,
             'views', coalesce(s.views, 0),
             'opens', (select count(*) from public.ad_opens o where o.ad_key = a.id::text))
           order by a.created_at desc)
      from public.ads a
      left join public.ad_stats s on s.ad_id = a.id
      left join public.ad_categories c on c.id = a.category_id
     where a.owner_phone = p_phone), '[]'::jsonb);
end;
$$;

-- The feed with categories: {ads: [...], categories: [...]}. Every visitor gets the same answer
-- (the app keeps the ads of the member's governorate and of all Egypt).
create or replace function public.ads_feed_v3()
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
-- 3. «أعلن معانا»: requests to become an advertiser
-- ---------------------------------------------------------------------

alter table public.members add column if not exists advertiser_category_id uuid
  references public.ad_categories (id) on delete set null;

create table if not exists public.advertiser_requests (
  id            uuid        primary key default gen_random_uuid(),
  phone         text        not null,
  name          text        not null,
  contact_phone text        not null,
  category_id   uuid        references public.ad_categories (id) on delete set null,
  new_category  text        not null default '',
  status        text        not null default 'pending',
  review_note   text        not null default '',
  created_at    timestamptz not null default now(),
  decided_at    timestamptz,
  constraint advertiser_requests_status_check check (status in ('pending', 'approved', 'rejected')),
  constraint advertiser_requests_contact_check check (contact_phone ~ '^01[0125][0-9]{8}$')
);
create unique index if not exists advertiser_requests_one_pending
  on public.advertiser_requests (phone) where status = 'pending';
create index if not exists advertiser_requests_created_idx on public.advertiser_requests (created_at desc);

alter table public.advertiser_requests enable row level security;
drop policy if exists "advertiser_requests: admin all" on public.advertiser_requests;
create policy "advertiser_requests: admin all" on public.advertiser_requests
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

create or replace function public.request_advertiser(
  p_phone text, p_name text, p_contact_phone text, p_category_id uuid, p_new_category text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name    text := left(regexp_replace(trim(coalesce(p_name, '')), '\s+', ' ', 'g'), 60);
  v_contact text := regexp_replace(coalesce(p_contact_phone, ''), '[^0-9]', '', 'g');
  v_new     text := regexp_replace(trim(coalesce(p_new_category, '')), '\s+', ' ', 'g');
  v_id      uuid;
begin
  perform public._require_me(p_phone);
  if exists (select 1 from public.members m where m.phone = p_phone and m.can_advertise) then
    raise exception 'انت معلن بالفعل، تقدر تنشر إعلانك على طول';
  end if;
  if exists (select 1 from public.advertiser_requests r where r.phone = p_phone and r.status = 'pending') then
    raise exception 'طلبك لسه تحت المراجعة، تابع الإشعارات';
  end if;
  if (select count(*) from public.advertiser_requests r
       where r.phone = p_phone and r.created_at > now() - interval '1 day') >= 3 then
    raise exception 'حاول تاني بكرة';
  end if;
  if char_length(v_name) < 2 then
    raise exception 'اكتب الاسم اللي هيظهر على إعلاناتك';
  end if;
  if v_contact ~ '^20' and char_length(v_contact) = 12 then
    v_contact := '0' || substr(v_contact, 3);
  end if;
  if v_contact !~ '^01[0125][0-9]{8}$' then
    raise exception 'رقم التواصل لازم يكون رقم موبايل مصري صحيح';
  end if;
  if v_new <> '' then
    if char_length(v_new) not between 2 and 30 then
      raise exception 'اسم الفئة من 2 لـ 30 حرف';
    end if;
  elsif p_category_id is null
        or not exists (select 1 from public.ad_categories c where c.id = p_category_id and c.status = 'active') then
    raise exception 'اختار فئة إعلاناتك';
  end if;
  insert into public.advertiser_requests (phone, name, contact_phone, category_id, new_category)
  values (p_phone, v_name, v_contact, case when v_new = '' then p_category_id end, v_new)
  returning id into v_id;
  insert into public.admin_notifications (title, body)
  values ('طلب معلن جديد 📣', v_name || ' (' || p_phone || ')' ||
          coalesce(' • ' || nullif(v_new, ''), ' • ' || (select c.name from public.ad_categories c where c.id = p_category_id), ''));
  return jsonb_build_object('id', v_id, 'status', 'pending');
end;
$$;

-- The member's latest request (null if none): the app shows «طلبك تحت المراجعة».
create or replace function public.my_advertiser_request(p_phone text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  perform public._require_me(p_phone);
  return (select jsonb_build_object('id', r.id, 'status', r.status, 'review_note', r.review_note,
                                    'created_at', r.created_at)
            from public.advertiser_requests r
           where r.phone = p_phone
           order by r.created_at desc limit 1);
end;
$$;

create or replace function public.admin_review_advertiser_request(p_id uuid, p_approve boolean, p_note text default '')
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_r   public.advertiser_requests;
  v_cat uuid;
begin
  if not public.is_admin() then
    raise exception 'لا تملك صلاحية تنفيذ هذه العملية';
  end if;
  select * into v_r from public.advertiser_requests where id = p_id for update;
  if not found or v_r.status <> 'pending' then
    raise exception 'الطلب ده اتراجع قبل كده';
  end if;
  if p_approve then
    v_cat := coalesce(public._category_for(null, null, v_r.new_category), v_r.category_id);
    update public.members
       set can_advertise = true,
           name = v_r.name,
           advertiser_category_id = v_cat
     where phone = v_r.phone;
    update public.advertiser_requests
       set status = 'approved', decided_at = now(), category_id = v_cat
     where id = p_id;
    perform public._notify(v_r.phone, 'system', 'بقيت معلن ✓',
                           'دوس «نشر» في الرئيسية وانشر أول إعلان ليك.', jsonb_build_object('route', '/'));
  else
    update public.advertiser_requests
       set status = 'rejected', decided_at = now(), review_note = left(trim(coalesce(p_note, '')), 200)
     where id = p_id;
    perform public._notify(v_r.phone, 'system', 'طلب المعلن اترفض',
                           coalesce(nullif(left(trim(coalesce(p_note, '')), 200), ''), 'كلّم الإدارة لو محتاج تفاصيل.'),
                           jsonb_build_object('route', '/notifications'));
  end if;
end;
$$;

-- ---------------------------------------------------------------------
-- 4. Coupons: own permission, buyers, «تم التسليم»
-- ---------------------------------------------------------------------

alter table public.members add column if not exists can_create_coupons boolean not null default true;

create or replace function public._require_coupon_maker(p_phone text)
returns void
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  perform public._require_advertiser(p_phone);
  if not exists (select 1 from public.members m where m.phone = p_phone and m.can_create_coupons) then
    raise exception 'ماعندكش صلاحية نشر كوبونات، كلّم الإدارة';
  end if;
end;
$$;

-- Same as 20261206000000, now behind the coupon permission.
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
  perform public._require_coupon_maker(p_phone);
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

-- my_roles() gains `coupons` (old apps ignore the extra key).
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
                                    'coupons', m.can_advertise and m.can_create_coupons,
                                    'needs_approval', public._needs_approval(),
                                    'category_id', m.advertiser_category_id)
            from public.members m where m.phone = p_phone);
end;
$$;

-- admin_set_member_roles() plus the coupon permission (null keeps the current value).
create or replace function public.admin_set_member_roles_v2(
  p_phone text, p_advertise boolean, p_rewards boolean, p_coupons boolean)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'لا تملك صلاحية تنفيذ هذه العملية';
  end if;
  update public.members
     set can_advertise = coalesce(p_advertise, can_advertise),
         can_create_rewards = coalesce(p_rewards, can_create_rewards),
         can_create_coupons = coalesce(p_coupons, can_create_coupons)
   where phone = p_phone and pin_hash is not null;
  if not found then
    raise exception 'العضو غير موجود';
  end if;
  return (select jsonb_build_object('advertiser', m.can_advertise, 'rewards', m.can_create_rewards,
                                    'coupons', m.can_create_coupons)
            from public.members m where m.phone = p_phone);
end;
$$;

-- Marks a bought code as handed over and tells the member (shared by admin and advertiser).
create or replace function public._deliver_redemption(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_r     public.coupon_redemptions;
  v_title text;
begin
  select * into v_r from public.coupon_redemptions where id = p_id for update;
  if not found then
    raise exception 'الكود ده مش موجود';
  end if;
  if v_r.used_at is not null then
    raise exception 'الكود ده اتسلّم قبل كده (%)',
      to_char(v_r.used_at at time zone 'Africa/Cairo', 'YYYY-MM-DD HH24:MI');
  end if;
  update public.coupon_redemptions set used_at = now() where id = p_id returning * into v_r;
  select c.title into v_title from public.coupons c where c.id = v_r.coupon_id;
  perform public._notify(v_r.phone, 'system', 'استلمت كوبونك ✓', '«' || coalesce(v_title, '') || '»',
                         jsonb_build_object('route', '/rewards/coupons'));
  return jsonb_build_object('id', v_r.id, 'used_at', v_r.used_at);
end;
$$;

create or replace function public.admin_deliver_coupon(p_redemption_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'لا تملك صلاحية تنفيذ هذه العملية';
  end if;
  return public._deliver_redemption(p_redemption_id);
end;
$$;

create or replace function public.deliver_coupon(p_phone text, p_redemption_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public._require_me(p_phone);
  if not exists (select 1 from public.coupon_redemptions r join public.coupons c on c.id = r.coupon_id
                  where r.id = p_redemption_id and c.owner_phone = p_phone) then
    raise exception 'الكود ده مش لكوبوناتك';
  end if;
  return public._deliver_redemption(p_redemption_id);
end;
$$;

-- Who bought one of the advertiser's coupons: name, the end of the number, code, handed over.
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
      left join public.members m on m.phone = r.phone
     where r.coupon_id = p_coupon_id), '[]'::jsonb);
end;
$$;

-- ---------------------------------------------------------------------
-- 5. Privileges
-- ---------------------------------------------------------------------

revoke execute on function
  public._category_color(bigint),
  public._category_for(text, uuid, text),
  public._ads_activate_category(),
  public._require_coupon_maker(text),
  public._deliver_redemption(uuid),
  public.advertiser_save_ad_v2(text, uuid, text, text, text, text, text, timestamptz, uuid, text, text),
  public.my_ads_v2(text),
  public.ads_feed_v3(),
  public.request_advertiser(text, text, text, uuid, text),
  public.my_advertiser_request(text),
  public.admin_review_advertiser_request(uuid, boolean, text),
  public.admin_set_member_roles_v2(text, boolean, boolean, boolean),
  public.admin_deliver_coupon(uuid),
  public.deliver_coupon(text, uuid),
  public.my_coupon_buyers(text, uuid)
from public, anon, authenticated;

grant execute on function
  public.advertiser_save_ad_v2(text, uuid, text, text, text, text, text, timestamptz, uuid, text, text),
  public.my_ads_v2(text),
  public.ads_feed_v3(),
  public.request_advertiser(text, text, text, uuid, text),
  public.my_advertiser_request(text),
  public.deliver_coupon(text, uuid),
  public.my_coupon_buyers(text, uuid)
to anon, authenticated;

grant execute on function
  public.admin_review_advertiser_request(uuid, boolean, text),
  public.admin_set_member_roles_v2(text, boolean, boolean, boolean),
  public.admin_deliver_coupon(uuid)
to authenticated;

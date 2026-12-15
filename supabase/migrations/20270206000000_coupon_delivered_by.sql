-- Who handed over each coupon: shown next to the delivery time in the buyers list.
-- delivered_by is the member's phone, or 'admin' when the admin pressed «تم التسليم».
-- Coupons handed over before this change have none.

alter table public.coupon_redemptions add column if not exists delivered_by text;

create or replace function public._deliverer_name(p_by text)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select case
    when p_by is null then null
    when p_by = 'admin' then 'الإدارة'
    else coalesce(nullif(trim((select m.name from public.members m where m.phone = p_by)), ''), p_by)
  end;
$$;

create or replace function public.admin_deliver_coupon(p_redemption_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v jsonb;
begin
  if not public.is_admin() then
    raise exception 'لا تملك صلاحية تنفيذ هذه العملية';
  end if;
  v := public._deliver_redemption(p_redemption_id);
  update public.coupon_redemptions set delivered_by = 'admin' where id = p_redemption_id;
  return v;
end;
$$;

create or replace function public.deliver_coupon(p_phone text, p_redemption_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v jsonb;
begin
  perform public._require_me(p_phone);
  if not exists (select 1 from public.coupon_redemptions r join public.coupons c on c.id = r.coupon_id
                  where r.id = p_redemption_id and public._can_deliver(p_phone, c.owner_phone)) then
    raise exception 'الكود ده مش لكوبوناتك';
  end if;
  v := public._deliver_redemption(p_redemption_id);
  update public.coupon_redemptions set delivered_by = p_phone where id = p_redemption_id;
  return v;
end;
$$;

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
  perform public._require_me(p_phone);
  -- Neither an advertiser nor somebody's helper: the same message as before.
  if not exists (select 1 from public.delegates d where d.member_phone = p_phone) then
    perform public._require_advertiser(p_phone);
  end if;
  select r.* into v_r
    from public.coupon_redemptions r join public.coupons c on c.id = r.coupon_id
   where r.code = upper(trim(coalesce(p_code, ''))) and public._can_deliver(p_phone, c.owner_phone)
   for update of r;
  if not found then
    raise exception 'الكود ده مش صحيح أو مش لكوبوناتك';
  end if;
  if v_r.used_at is not null then
    raise exception 'الكود ده اتستخدم قبل كده (%)',
      to_char(v_r.used_at at time zone 'Africa/Cairo', 'YYYY-MM-DD HH24:MI');
  end if;
  update public.coupon_redemptions set used_at = now(), delivered_by = p_phone where id = v_r.id;
  select c.title into v_title from public.coupons c where c.id = v_r.coupon_id;
  select m.name into v_name from public.members m where m.phone = v_r.phone;
  perform public._notify(v_r.phone, 'system', 'استخدمت كوبونك ✓', '«' || v_title || '»',
                         jsonb_build_object('route', '/rewards/coupons'));
  return jsonb_build_object(
    'ok', true, 'title', v_title,
    'member', split_part(trim(coalesce(v_name, '')), ' ', 1),
    'name', trim(coalesce(v_name, '')), 'phone', v_r.phone, 'code', v_r.code);
end;
$$;

-- A scan of a code already handed over also says who handed it over.
create or replace function public.peek_coupon_code(p_phone text, p_code text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_r     public.coupon_redemptions;
  v_title text;
  v_name  text;
begin
  perform public._require_me(p_phone);
  if not exists (select 1 from public.delegates d where d.member_phone = p_phone) then
    perform public._require_advertiser(p_phone);
  end if;
  select r.* into v_r
    from public.coupon_redemptions r join public.coupons c on c.id = r.coupon_id
   where r.code = upper(trim(coalesce(p_code, ''))) and public._can_deliver(p_phone, c.owner_phone);
  if not found then
    raise exception 'الكود ده مش صحيح أو مش لكوبوناتك';
  end if;
  select c.title into v_title from public.coupons c where c.id = v_r.coupon_id;
  select m.name into v_name from public.members m where m.phone = v_r.phone;
  return jsonb_build_object(
    'code', v_r.code, 'title', v_title, 'name', trim(coalesce(v_name, '')),
    'phone', v_r.phone, 'used_at', v_r.used_at,
    'delivered_by_name', public._deliverer_name(v_r.delivered_by));
end;
$$;

-- Buyers now carry who handed each coupon over.
create or replace function public.my_coupon_buyers(p_phone text, p_coupon_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  perform public._require_me(p_phone);
  if not exists (select 1 from public.coupons c
                  where c.id = p_coupon_id and public._can_deliver(p_phone, c.owner_phone)) then
    raise exception 'الكوبون ده مش بتاعك';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', r.id, 'name', coalesce(m.name, ''), 'phone_end', right(r.phone, 4),
             'code', r.code, 'created_at', r.created_at, 'used_at', r.used_at, 'rating', r.rating,
             'delivered_by_name', public._deliverer_name(r.delivered_by))
           order by r.created_at desc)
      from public.coupon_redemptions r
      join public.coupons c on c.id = r.coupon_id and c.round = r.round
      left join public.members m on m.phone = r.phone
     where r.coupon_id = p_coupon_id), '[]'::jsonb);
end;
$$;

revoke execute on function public._deliverer_name(text) from public, anon, authenticated;

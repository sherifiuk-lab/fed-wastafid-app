-- Scanning a buyer's coupon QR at the shop.
--
-- Whoever may hand over a coupon (its owner, an advertiser's helper, or a helper the admin allowed
-- for every coupon) scans the buyer's QR from any phone logged into that account. Before
-- handing over they see who bought it: peek_coupon_code shows the buyer without delivering;
-- confirm_coupon_code (unchanged rules) now also returns the buyer's full name and number.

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
    'phone', v_r.phone, 'used_at', v_r.used_at);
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
  update public.coupon_redemptions set used_at = now() where id = v_r.id;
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

revoke execute on function public.peek_coupon_code(text, text) from public, anon, authenticated;
-- The app calls with the publishable key (anon); _require_me checks the session.
grant execute on function public.peek_coupon_code(text, text) to anon, authenticated;

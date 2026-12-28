-- The admin deletes any coupon, and hands over many codes at once.
--   admin_delete_coupon_v2(): deletes even while buyers still wait for theirs; with p_refund, the
--     points of every code not handed over go back to its buyer first.
--   admin_deliver_coupons(): «تم التسليم» for a list of codes in one go; the ones already handed
--     over are skipped, so two people pressing together is harmless.
-- admin_delete_coupon() stays as it was for old app versions. Re-runnable.

create or replace function public.admin_delete_coupon_v2(p_id uuid, p_refund boolean)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_waiting  integer;
  v_refunded integer := 0;
begin
  if not public.is_admin() then
    raise exception 'لا تملك صلاحية تنفيذ هذه العملية';
  end if;
  -- Locks the coupon, so nobody buys or gets a code between the refund and the delete.
  perform 1 from public.coupons c where c.id = p_id for update;
  if not found then
    raise exception 'الكوبون مش موجود';
  end if;
  perform 1 from public.coupon_redemptions r where r.coupon_id = p_id for update;
  select count(*) into v_waiting
    from public.coupon_redemptions r where r.coupon_id = p_id and r.used_at is null;
  if coalesce(p_refund, true) and v_waiting > 0 then
    perform set_config('fw.points_reason', 'coupon', true);
    with back as (
      select r.phone, sum(r.points)::integer as points
        from public.coupon_redemptions r
       where r.coupon_id = p_id and r.used_at is null
       group by r.phone
    ), paid as (
      update public.members m set points = m.points + b.points
        from back b where m.phone = b.phone
      returning b.points
    )
    select coalesce(sum(p.points), 0) into v_refunded from paid p;
    perform set_config('fw.points_reason', '', true);
  end if;
  delete from public.coupons where id = p_id;
  return jsonb_build_object('ok', true, 'waiting', v_waiting, 'refunded', v_refunded);
end;
$$;

create or replace function public.admin_deliver_coupons(p_redemption_ids uuid[])
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id   uuid;
  v_done integer := 0;
begin
  if not public.is_admin() then
    raise exception 'لا تملك صلاحية تنفيذ هذه العملية';
  end if;
  for v_id in
    select r.id from public.coupon_redemptions r
     where r.id = any (p_redemption_ids) and r.used_at is null
     order by r.id
     for update
  loop
    perform public.admin_deliver_coupon(v_id);
    v_done := v_done + 1;
  end loop;
  return jsonb_build_object('ok', true, 'delivered', v_done);
end;
$$;

revoke execute on function
  public.admin_delete_coupon_v2(uuid, boolean), public.admin_deliver_coupons(uuid[])
  from public, anon, authenticated;
grant execute on function
  public.admin_delete_coupon_v2(uuid, boolean), public.admin_deliver_coupons(uuid[])
  to authenticated;
notify pgrst, 'reload schema';

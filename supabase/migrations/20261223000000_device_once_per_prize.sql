-- =====================================================================
-- Migration 24: one device, one entry per prize; participants newest first.
--   1. device_uses + draw_join_v2(phone, reward, device) + redeem_coupon_v2(phone, coupon, device):
--      the same device (any phone number) cannot enter the same draw round or take the same
--      coupon round twice. A new number on a new device registers and takes part as before.
--   2. draw_participants(): newest joiner first (same name and arguments).
-- Re-runnable; draw_join / redeem_coupon are untouched (HANDOFF §0 rule 6).
-- =====================================================================

create table if not exists public.device_uses (
  kind       text        not null check (kind in ('draw', 'coupon')),
  target     text        not null,
  device_id  text        not null,
  phone      text        not null,
  created_at timestamptz not null default now(),
  primary key (kind, target, device_id)
);
alter table public.device_uses enable row level security;
-- No policies: only the security definer functions below touch it.

create or replace function public._claim_device(p_kind text, p_target text, p_device text, p_phone text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_device is null or p_device !~ '^[A-Za-z0-9-]{8,64}$' then
    raise exception 'مقدرناش نتعرف على جهازك، حدّث التطبيق وجرّب تاني';
  end if;
  insert into public.device_uses (kind, target, device_id, phone)
  values (p_kind, p_target, p_device, p_phone)
  on conflict do nothing;
  if not found then
    -- Raising rolls back the whole entry (points included).
    if p_kind = 'draw' then
      raise exception 'إنت استخدمت الجهاز ده للسحب على الجايزة دي قبل كده، ومينفعش تستخدم نفس الجهاز مرتين في نفس الجايزة';
    end if;
    raise exception 'إنت استخدمت الجهاز ده للكوبون ده قبل كده، ومينفعش تستخدم نفس الجهاز مرتين في نفس الكوبون';
  end if;
end;
$$;
revoke execute on function public._claim_device(text, text, text, text) from public, anon, authenticated;

create or replace function public.draw_join_v2(p_phone text, p_reward_id uuid, p_device text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_res jsonb;
begin
  v_res := public.draw_join(p_phone, p_reward_id);
  perform public._claim_device('draw', v_res -> 'item' ->> 'round_id', p_device, p_phone);
  return v_res;
end;
$$;

create or replace function public.redeem_coupon_v2(p_phone text, p_coupon_id uuid, p_device text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_res jsonb;
  v_round integer;
begin
  v_res := public.redeem_coupon(p_phone, p_coupon_id);
  select c.round into v_round from public.coupons c where c.id = p_coupon_id;
  perform public._claim_device('coupon', p_coupon_id::text || ':' || coalesce(v_round, 0)::text, p_device, p_phone);
  return v_res;
end;
$$;

revoke execute on function public.draw_join_v2(text, uuid, text) from public, anon, authenticated;
grant execute on function public.draw_join_v2(text, uuid, text) to anon, authenticated;
revoke execute on function public.redeem_coupon_v2(text, uuid, text) from public, anon, authenticated;
grant execute on function public.redeem_coupon_v2(text, uuid, text) to anon, authenticated;

-- Newest joiner first.
create or replace function public.draw_participants(
  p_phone text, p_round_id uuid, p_offset integer default 0, p_limit integer default 40)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  perform public._require_me(p_phone);
  return jsonb_build_object(
    'total', (select count(*) from public.draw_entries e where e.round_id = p_round_id),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
               'name', array_to_string((regexp_split_to_array(trim(x.name), '\s+'))[1:2], ' '),
               'avatar', coalesce(x.avatar, ''), 'joined_at', x.joined_at, 'me', x.phone = p_phone)
             order by x.joined_at desc, x.phone desc)
        from (select e.name, e.phone, e.joined_at, m.avatar
                from public.draw_entries e
                left join public.members m on m.phone = e.phone
               where e.round_id = p_round_id
               order by e.joined_at desc, e.phone desc
               offset greatest(0, p_offset) limit least(60, greatest(1, p_limit))) x), '[]'::jsonb));
end;
$$;

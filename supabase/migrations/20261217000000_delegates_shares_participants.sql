-- =====================================================================
-- Migration 18: delegated permissions, share points, draw participants.
--   1. delegates: the admin (for everything) or an advertiser (for their own coupons) lets
--      a registered member confirm coupon delivery. my_roles() gains `delegate`.
--   2. share_item(): a share button on every coupon and prize; the member gets
--      `points_per_share` ONCE per item, however many times they share it.
--   3. draw_participants(): the full, paged list of a draw's entrants for registered members.
--      The wheel now carries up to 200 entrants (it was 24).
-- Nothing is renamed or removed (HANDOFF §0 rule 6); existing RPCs only widen who may call them.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Delegated permissions
-- ---------------------------------------------------------------------

create table if not exists public.delegates (
  id           uuid        primary key default gen_random_uuid(),
  member_phone text        not null references public.members (phone) on delete cascade,
  -- null = given by the admin, for every coupon; otherwise the advertiser whose coupons it covers.
  scope_phone  text        references public.members (phone) on delete cascade,
  permission   text        not null,
  granted_by   text        not null default 'admin',
  created_at   timestamptz not null default now(),
  constraint delegates_permission_check check (permission in ('deliver_coupons'))
);
create unique index if not exists delegates_unique
  on public.delegates (member_phone, coalesce(scope_phone, ''), permission);
create index if not exists delegates_scope_idx on public.delegates (scope_phone);

alter table public.delegates enable row level security;
drop policy if exists "delegates: admin all" on public.delegates;
create policy "delegates: admin all" on public.delegates
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- May this member hand over / confirm coupons of this owner (null owner = the admin's own)?
create or replace function public._can_deliver(p_phone text, p_owner text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select (p_owner is not null and p_owner = p_phone)
      or exists (select 1 from public.delegates d
                  where d.member_phone = p_phone and d.permission = 'deliver_coupons'
                    and (d.scope_phone is null or d.scope_phone = p_owner));
$$;

-- Same three RPCs, same arguments: a delegate may now call them for what they cover.
create or replace function public.deliver_coupon(p_phone text, p_redemption_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public._require_me(p_phone);
  if not exists (select 1 from public.coupon_redemptions r join public.coupons c on c.id = r.coupon_id
                  where r.id = p_redemption_id and public._can_deliver(p_phone, c.owner_phone)) then
    raise exception 'الكود ده مش لكوبوناتك';
  end if;
  return public._deliver_redemption(p_redemption_id);
end;
$$;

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
             'code', r.code, 'created_at', r.created_at, 'used_at', r.used_at, 'rating', r.rating)
           order by r.created_at desc)
      from public.coupon_redemptions r
      join public.coupons c on c.id = r.coupon_id and c.round = r.round
      left join public.members m on m.phone = r.phone
     where r.coupon_id = p_coupon_id), '[]'::jsonb);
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
  return jsonb_build_object('ok', true, 'title', v_title, 'member', split_part(trim(coalesce(v_name, '')), ' ', 1));
end;
$$;

-- The coupons somebody else let this member hand over (with buyers), newest first.
create or replace function public.delegate_coupons(p_phone text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  perform public._require_me(p_phone);
  return coalesce((
    select jsonb_agg(x.j order by x.created_at desc)
      from (select c.created_at,
                   jsonb_build_object(
                     'id', c.id, 'title', c.title, 'advertiser', coalesce(o.name, ''),
                     'redeemed', (select count(*) from public.coupon_redemptions r where r.coupon_id = c.id),
                     'used', (select count(*) from public.coupon_redemptions r
                               where r.coupon_id = c.id and r.used_at is not null)) as j
              from public.coupons c
              left join public.members o on o.phone = c.owner_phone
             where public._can_deliver(p_phone, c.owner_phone)
               and c.owner_phone is distinct from p_phone
               and exists (select 1 from public.coupon_redemptions r where r.coupon_id = c.id)
             order by c.created_at desc
             limit 100) x), '[]'::jsonb);
end;
$$;

-- my_roles() gains `delegate` (and keeps every key it had, min_reward_points included).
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
                                    'min_reward_points', public._setting_int('advertiser_min_reward_points', 5),
                                    'category_id', m.advertiser_category_id,
                                    'delegate', exists (select 1 from public.delegates d
                                                         where d.member_phone = m.phone))
            from public.members m where m.phone = p_phone);
end;
$$;

-- ---- Admin: grant / revoke / list (for every coupon) ----

create or replace function public.admin_grant_permission(p_phone text, p_permission text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'لا تملك صلاحية تنفيذ هذه العملية';
  end if;
  if not exists (select 1 from public.members m where m.phone = p_phone and m.pin_hash is not null) then
    raise exception 'العضو غير موجود';
  end if;
  insert into public.delegates (member_phone, scope_phone, permission, granted_by)
  values (p_phone, null, p_permission, 'admin')
  on conflict (member_phone, coalesce(scope_phone, ''), permission) do nothing;
  if found then
    perform public._notify(p_phone, 'system', 'اتضافتلك صلاحية ✓',
                           'الإدارة سمحتلك تأكّد تسليم الكوبونات. هتلاقيها في «⋮» في شجرتي.',
                           jsonb_build_object('route', '/tree'), true);
  end if;
end;
$$;

create or replace function public.admin_revoke_permission(p_phone text, p_permission text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'لا تملك صلاحية تنفيذ هذه العملية';
  end if;
  delete from public.delegates d
   where d.member_phone = p_phone and d.scope_phone is null and d.permission = p_permission;
end;
$$;

create or replace function public.admin_list_delegates()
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
             'id', d.id, 'phone', d.member_phone, 'name', coalesce(m.name, ''),
             'scope_phone', d.scope_phone, 'scope_name', coalesce(s.name, ''),
             'permission', d.permission, 'created_at', d.created_at)
           order by d.created_at desc)
      from public.delegates d
      join public.members m on m.phone = d.member_phone
      left join public.members s on s.phone = d.scope_phone), '[]'::jsonb);
end;
$$;

-- ---- Advertiser: the same, for their own coupons, to a registered member (5 at most) ----

create or replace function public.advertiser_grant_delegate(p_phone text, p_target text, p_permission text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name text;
begin
  perform public._require_advertiser(p_phone);
  if p_target = p_phone then
    raise exception 'ده رقمك إنت';
  end if;
  select m.name into v_name from public.members m where m.phone = p_target and m.pin_hash is not null;
  if not found then
    raise exception 'الرقم ده مش مسجّل في التطبيق';
  end if;
  if (select count(*) from public.delegates d where d.scope_phone = p_phone) >= 5
     and not exists (select 1 from public.delegates d
                      where d.scope_phone = p_phone and d.member_phone = p_target
                        and d.permission = p_permission) then
    raise exception 'وصلت للحد الأقصى (٥ أشخاص)';
  end if;
  insert into public.delegates (member_phone, scope_phone, permission, granted_by)
  values (p_target, p_phone, p_permission, p_phone)
  on conflict (member_phone, coalesce(scope_phone, ''), permission) do nothing;
  if found then
    perform public._notify(p_target, 'system', 'اتضافتلك صلاحية ✓',
                           (select m.name from public.members m where m.phone = p_phone)
                             || ' سمحلك تأكّد تسليم كوبوناته. هتلاقيها في «⋮» في شجرتي.',
                           jsonb_build_object('route', '/tree'), true);
  end if;
end;
$$;

create or replace function public.advertiser_revoke_delegate(p_phone text, p_target text, p_permission text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public._require_me(p_phone);
  delete from public.delegates d
   where d.scope_phone = p_phone and d.member_phone = p_target and d.permission = p_permission;
end;
$$;

create or replace function public.advertiser_list_delegates(p_phone text)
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
             'phone', d.member_phone, 'name', coalesce(m.name, ''), 'permission', d.permission,
             'created_at', d.created_at) order by d.created_at desc)
      from public.delegates d
      join public.members m on m.phone = d.member_phone
     where d.scope_phone = p_phone), '[]'::jsonb);
end;
$$;

-- ---------------------------------------------------------------------
-- 2. Share points: once per item, whatever the number of shares
-- ---------------------------------------------------------------------

insert into public.settings (key, value)
values ('points_per_share', '1'::jsonb)
on conflict (key) do nothing;

create table if not exists public.share_awards (
  phone      text        not null,
  kind       text        not null,
  item_id    uuid        not null,
  awarded    integer     not null default 0,
  created_at timestamptz not null default now(),
  primary key (phone, kind, item_id),
  constraint share_awards_kind_check check (kind in ('coupon', 'reward'))
);
alter table public.share_awards enable row level security;
drop policy if exists "share_awards: admin all" on public.share_awards;
create policy "share_awards: admin all" on public.share_awards
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- The share button. The first share of an item pays `points_per_share`; later ones pay nothing.
-- A device-side share cannot be verified, so at most 10 paid shares per (Cairo) day.
create or replace function public.share_item(p_phone text, p_kind text, p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_points integer := greatest(0, public._setting_int('points_per_share', 1));
  v_today  integer;
begin
  perform public._require_me(p_phone);
  if p_kind = 'coupon' then
    if not exists (select 1 from public.coupons c where c.id = p_id and c.status = 'published') then
      raise exception 'الكوبون ده مش متاح';
    end if;
  elsif p_kind = 'reward' then
    if not exists (select 1 from public.rewards r where r.id = p_id) then
      raise exception 'الجايزة دي مش موجودة';
    end if;
  else
    raise exception 'نوع غير معروف';
  end if;
  if exists (select 1 from public.share_awards a
              where a.phone = p_phone and a.kind = p_kind and a.item_id = p_id) then
    return jsonb_build_object('awarded', 0, 'already', true);
  end if;
  select count(*) into v_today from public.share_awards a
   where a.phone = p_phone and a.awarded > 0
     and (a.created_at at time zone 'Africa/Cairo')::date = public._cairo_today();
  if v_today >= 10 then
    v_points := 0;
  end if;
  insert into public.share_awards (phone, kind, item_id, awarded)
  values (p_phone, p_kind, p_id, v_points)
  on conflict do nothing;
  if v_points > 0 then
    update public.members set points = points + v_points where phone = p_phone;
  end if;
  return jsonb_build_object('awarded', v_points, 'already', false);
end;
$$;

-- ---------------------------------------------------------------------
-- 3. Draw participants for registered members; the wheel carries up to 200 entrants
-- ---------------------------------------------------------------------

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
             order by x.joined_at, x.phone)
        from (select e.name, e.phone, e.joined_at, m.avatar
                from public.draw_entries e
                left join public.members m on m.phone = e.phone
               where e.round_id = p_round_id
               order by e.joined_at, e.phone
               offset greatest(0, p_offset) limit least(60, greatest(1, p_limit))) x), '[]'::jsonb));
end;
$$;

-- Same item as before, the wheel simply shows more of the entrants (winners first).
create or replace function public._draw_item(p_round public.draw_rounds, p_me text)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'reward_id', w.id, 'title', w.title, 'desc', w.description, 'points', w.points,
    'sponsor', coalesce(nullif(p_round.sponsor_name, ''), w.sponsor_name),
    'winners_count', p_round.winners_count, 'min', p_round.min_participants,
    'deduct', p_round.deduct_points,
    'round_id', p_round.id, 'status', p_round.status,
    'countdown', p_round.countdown_minutes,
    'draw_at', p_round.draw_at, 'drawn_at', p_round.drawn_at,
    'results_until', p_round.drawn_at + public._draw_results_for(),
    'joined', (select count(*) from public.draw_entries e where e.round_id = p_round.id),
    'me_joined', p_me is not null
                 and exists (select 1 from public.draw_entries e
                              where e.round_id = p_round.id and e.phone = p_me),
    'wheel', coalesce((
        select jsonb_agg(jsonb_build_object('n', s.n, 'k', s.k) order by s.k)
          from (select array_to_string((regexp_split_to_array(trim(e.name), '\s+'))[1:2], ' ') as n,
                       left(md5(e.phone || p_round.id::text), 8) as k
                  from public.draw_entries e
                  left join public.draw_winners dw on dw.round_id = e.round_id and dw.phone = e.phone
                 where e.round_id = p_round.id
                 order by (dw.phone is not null) desc, md5(e.phone || p_round.id::text)
                 limit 200) s), '[]'::jsonb),
    'winners', coalesce((
        select jsonb_agg(jsonb_build_object(
                 'rank', dw.rank,
                 'name', array_to_string((regexp_split_to_array(trim(dw.name), '\s+'))[1:2], ' '),
                 'phone_hint', left(dw.phone, 3) || '•••••' || right(dw.phone, 3),
                 'k', left(md5(dw.phone || p_round.id::text), 8),
                 'me', p_me is not null and dw.phone = p_me)
               order by dw.rank)
          from public.draw_winners dw
         where dw.round_id = p_round.id), '[]'::jsonb))
  from public.rewards w
  where w.id = p_round.reward_id;
$$;

-- ---------------------------------------------------------------------
-- 4. Privileges
-- ---------------------------------------------------------------------

revoke execute on function
  public._can_deliver(text, text),
  public.delegate_coupons(text),
  public.admin_grant_permission(text, text),
  public.admin_revoke_permission(text, text),
  public.admin_list_delegates(),
  public.advertiser_grant_delegate(text, text, text),
  public.advertiser_revoke_delegate(text, text, text),
  public.advertiser_list_delegates(text),
  public.share_item(text, text, uuid),
  public.draw_participants(text, uuid, integer, integer)
from public, anon, authenticated;

grant execute on function
  public.delegate_coupons(text),
  public.advertiser_grant_delegate(text, text, text),
  public.advertiser_revoke_delegate(text, text, text),
  public.advertiser_list_delegates(text),
  public.share_item(text, text, uuid),
  public.draw_participants(text, uuid, integer, integer)
to anon, authenticated;

grant execute on function
  public.admin_grant_permission(text, text),
  public.admin_revoke_permission(text, text),
  public.admin_list_delegates()
to authenticated;

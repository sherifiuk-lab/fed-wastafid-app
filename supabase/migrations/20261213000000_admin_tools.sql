-- =====================================================================
-- Admin tools (owner's request, 2026-12). Idempotent.
--
--   1. admin_adjust_points(): add or take points from a member, with a reason they see.
--   2. admin_broadcast(): a message from the admin to every registered member, pushed in the
--      same waves as a new ad (first 100 at once, +15 s per 1000 up to 5000, the rest over
--      10 minutes). _wave_delay() is that rule, now shared with new-ad notifications.
-- Coupon buyers, replacing an ad's file and deleting one admin notice need no database
-- change: the admin already has full access to those tables (RLS «admin all»).
-- =====================================================================

-- The delay for the n-th member (of total) in a notification wave.
create or replace function public._wave_delay(p_n bigint, p_total bigint)
returns interval
language sql
immutable
set search_path = public
as $$
  select case
    when p_n <= 100 then interval '0'
    when p_n <= 5000 then interval '15 seconds' * ceil((p_n - 100) / 1000.0)
    else interval '90 seconds'
         + interval '10 minutes' * ((p_n - 5000)::numeric / greatest(1, p_total - 5000))
  end;
$$;

-- Registered, not banned members, the most recently active first (wave order).
create or replace function public._wave_members(p_skip_owner text)
returns table (phone text, n bigint, total bigint)
language sql
stable
security definer
set search_path = public
as $$
  with targets as (
    select m.phone,
           row_number() over (order by (select max(s.last_used) from public.member_sessions s
                                         where s.phone = m.phone) desc nulls last,
                                       m.registered_at desc) as n
      from public.members m
     where m.pin_hash is not null
       and (m.banned_until is null or m.banned_until <= now())
       and m.phone is distinct from p_skip_owner
       and not exists (select 1 from public.follows f
                        where f.advertiser_phone = p_skip_owner and f.follower_phone = m.phone)
  )
  select t.phone, t.n, count(*) over () from targets t;
$$;

-- Same behaviour as 20261212000000, now through the shared helpers.
create or replace function public._ads_tell_everyone()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.status <> 'published'
     or (tg_op = 'UPDATE' and old.status = 'published')
     or (new.expires_at is not null and new.expires_at <= now()) then
    return null;
  end if;
  insert into public.user_notifications (phone, kind, title, body, data, push_at)
  select w.phone, 'ad_new', 'إعلان جديد 📢',
         coalesce(nullif(left(trim(new.title), 120), ''), 'في عرض جديد مستنيك'),
         jsonb_build_object('route', '/', 'ad', new.id),
         now() + public._wave_delay(w.n, w.total)
    from public._wave_members(new.owner_phone) w;
  return null;
end;
$$;

-- ---------------------------------------------------------------------
-- 1. Add or take points
-- ---------------------------------------------------------------------

create or replace function public.admin_adjust_points(p_phone text, p_delta integer, p_reason text)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_points integer;
  v_reason text := left(trim(coalesce(p_reason, '')), 200);
begin
  if not public.is_admin() then
    raise exception 'لا تملك صلاحية تنفيذ هذه العملية';
  end if;
  if coalesce(p_delta, 0) = 0 or abs(p_delta) > 1000000 then
    raise exception 'اكتب عدد نقاط صحيح';
  end if;
  select m.points into v_points from public.members m where m.phone = p_phone for update;
  if not found then
    raise exception 'العضو غير موجود';
  end if;
  if v_points + p_delta < 0 then
    raise exception 'الرصيد مايقلّش عن صفر (معاه % نقطة)', v_points;
  end if;
  update public.members set points = points + p_delta where phone = p_phone
  returning points into v_points;
  perform public._notify(
    p_phone, 'points',
    case when p_delta > 0 then '🎁 +' || p_delta || ' نقطة من الإدارة'
         else '−' || abs(p_delta) || ' نقطة من الإدارة' end,
    coalesce(nullif(v_reason, ''), 'رصيدك دلوقتي ' || v_points || ' نقطة'));
  return v_points;
end;
$$;

-- ---------------------------------------------------------------------
-- 2. A message to every member
-- ---------------------------------------------------------------------

create or replace function public.admin_broadcast(p_title text, p_body text)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_title text := left(trim(coalesce(p_title, '')), 80);
  v_body  text := left(trim(coalesce(p_body, '')), 300);
  v_count integer;
begin
  if not public.is_admin() then
    raise exception 'لا تملك صلاحية تنفيذ هذه العملية';
  end if;
  if v_title = '' then
    raise exception 'اكتب عنوان للإشعار';
  end if;
  insert into public.user_notifications (phone, kind, title, body, data, push_at)
  select w.phone, 'system', v_title, v_body, jsonb_build_object('route', '/notifications'),
         now() + public._wave_delay(w.n, w.total)
    from public._wave_members(null) w;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- ---------------------------------------------------------------------
-- 3. Privileges
-- ---------------------------------------------------------------------

revoke execute on function
  public._wave_delay(bigint, bigint),
  public._wave_members(text),
  public._ads_tell_everyone(),
  public.admin_adjust_points(text, integer, text),
  public.admin_broadcast(text, text)
from public, anon, authenticated;

grant execute on function
  public.admin_adjust_points(text, integer, text),
  public.admin_broadcast(text, text)
to authenticated;

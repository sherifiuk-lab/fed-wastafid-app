-- =====================================================================
-- Welcome points and new-ad notification waves (owner's request, 2026-12). Idempotent.
--
--   1. A member's first registration (site, link or app) gives `welcome_points` (100, set by
--      the admin) instead of the single starting point, with a «هدية التسجيل» notification.
--   2. A new ad reaches members in waves, most recently active first:
--        first 100 at once, then +15 s for every next 1000 up to 5000 members,
--        everyone after that spread over the following 10 minutes.
--   3. Pushes are dispatched every 15 seconds (was every minute) so the waves keep their timing.
-- =====================================================================

insert into public.settings (key, value) values ('welcome_points', '100'::jsonb)
on conflict (key) do nothing;

-- ---------------------------------------------------------------------
-- 1. Welcome points on the first registration
-- ---------------------------------------------------------------------

create or replace function public._members_registered_at()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_welcome integer;
begin
  if new.pin_hash is not null and new.registered_at is null then
    new.registered_at := now();
    v_welcome := greatest(0, public._setting_int('welcome_points', 100));
    if coalesce(new.points, 0) < v_welcome then
      new.points := v_welcome;
      perform public._notify(new.phone, 'points', '🎁 هدية التسجيل: +' || v_welcome || ' نقطة',
                             'أهلاً بيك في فيد واستفيد! نقاطك جاهزة للجوايز.');
    end if;
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------
-- 2. New ad: waves
-- ---------------------------------------------------------------------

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

  with targets as (
    select m.phone,
           row_number() over (order by (select max(s.last_used) from public.member_sessions s
                                         where s.phone = m.phone) desc nulls last, m.registered_at desc) as n
      from public.members m
     where m.pin_hash is not null
       and (m.banned_until is null or m.banned_until <= now())
       and m.phone is distinct from new.owner_phone
       and not exists (select 1 from public.follows f
                        where f.advertiser_phone = new.owner_phone and f.follower_phone = m.phone)
  ), sized as (
    select t.*, count(*) over () as total from targets t
  )
  insert into public.user_notifications (phone, kind, title, body, data, push_at)
  select s.phone, 'ad_new', 'إعلان جديد 📢',
         coalesce(nullif(left(trim(new.title), 120), ''), 'في عرض جديد مستنيك'),
         jsonb_build_object('route', '/', 'ad', new.id),
         now() + case
           when s.n <= 100 then interval '0'
           when s.n <= 5000 then interval '15 seconds' * ceil((s.n - 100) / 1000.0)
           else interval '90 seconds'
                + interval '10 minutes' * ((s.n - 5000)::numeric / greatest(1, s.total - 5000))
         end
    from sized s;
  return null;
end;
$$;

-- The wave time chosen above is kept; other new-ad rows (none today) still get a random one.
create or replace function public._push_policy()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_quiet interval;
begin
  if new.push then
    return new;
  end if;
  v_quiet := case new.kind
               when 'points' then interval '30 minutes'
               when 'ad_new' then interval '10 minutes'
               when 'draw_result' then interval '0'
               when 'draw_refund' then interval '0'
               when 'system' then interval '0'
             end;
  if v_quiet is null then
    return new;
  end if;
  new.push := v_quiet = interval '0'
              or not exists (select 1 from public.user_notifications n
                              where n.phone = new.phone and n.kind = new.kind and n.push
                                and n.created_at > now() - v_quiet);
  if new.push and new.kind = 'ad_new' and new.push_at is null then
    new.push_at := now() + random() * interval '2 minutes';
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------
-- 3. Dispatch every 15 seconds (pg_cron 1.5+), every minute where seconds aren't supported
-- ---------------------------------------------------------------------

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    begin
      perform cron.schedule('fw-dispatch-push', '15 seconds', 'select public.dispatch_push()');
    exception when others then
      perform cron.schedule('fw-dispatch-push', '* * * * *', 'select public.dispatch_push()');
    end;
  end if;
end $$;

revoke execute on function public._members_registered_at(), public._ads_tell_everyone(),
  public._push_policy() from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 4. The number on the app icon: unread notifications per member (push-dispatch only)
-- ---------------------------------------------------------------------

create or replace function public.push_unread_counts(p_phones text[])
returns table (phone text, unread bigint)
language sql
stable
security definer
set search_path = public
as $$
  select n.phone, count(*)
    from public.user_notifications n
   where n.phone = any (coalesce(p_phones, '{}'::text[])) and n.read_at is null
   group by n.phone;
$$;

revoke execute on function public.push_unread_counts(text[]) from public, anon, authenticated;
grant execute on function public.push_unread_counts(text[]) to service_role;

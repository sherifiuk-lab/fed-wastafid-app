-- =====================================================================
-- More notifications on the phone (owner's request, 2026-12). Idempotent.
--
-- Before, only the countdown start and wins reached the phone (push); everything else stayed
-- in the app's «الإشعارات». Now:
--   * points (someone opened your link / signed up from it): pushed, at most once every
--     30 minutes per member so a busy link doesn't ring all day (the rest stay in the app);
--   * draw result, refund, and «system» messages (followed advertiser's new offer/reward,
--     coupon reviews…): pushed;
--   * a NEW AD goes live: every registered member is told (kind ad_new), pushed at most once
--     every 10 minutes per member when several ads go up together. Followers of the
--     advertiser already get «عرض جديد من …», so they aren't told twice.
-- «draw_join» (your own action) stays in the app only.
--
-- No client RPC changes: a BEFORE INSERT trigger on user_notifications decides `push`.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. New kind: ad_new
-- ---------------------------------------------------------------------

alter table public.user_notifications drop constraint if exists user_notifications_kind_check;
alter table public.user_notifications add constraint user_notifications_kind_check check (kind in (
  'points', 'draw_join', 'draw_countdown', 'draw_win', 'draw_result', 'draw_refund', 'system',
  'ad_new'));

-- Recent pushes of one kind for a member (the throttle looks them up).
create index if not exists user_notifications_push_recent_idx
  on public.user_notifications (phone, kind, created_at desc) where push;

-- ---------------------------------------------------------------------
-- 2. Which notifications reach the phone
-- ---------------------------------------------------------------------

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
    return new;                                  -- already chosen by the caller (countdown, win)
  end if;
  v_quiet := case new.kind
               when 'points' then interval '30 minutes'
               when 'ad_new' then interval '10 minutes'
               when 'draw_result' then interval '0'
               when 'draw_refund' then interval '0'
               when 'system' then interval '0'
             end;
  if v_quiet is null then
    return new;                                  -- draw_join: in the app only
  end if;
  new.push := v_quiet = interval '0'
              or not exists (select 1 from public.user_notifications n
                              where n.phone = new.phone and n.kind = new.kind and n.push
                                and n.created_at > now() - v_quiet);
  return new;
end;
$$;

drop trigger if exists user_notifications_push_policy on public.user_notifications;
create trigger user_notifications_push_policy
  before insert on public.user_notifications
  for each row execute function public._push_policy();

-- ---------------------------------------------------------------------
-- 3. A new ad is live: tell every registered member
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
  insert into public.user_notifications (phone, kind, title, body, data)
  select m.phone, 'ad_new', 'إعلان جديد 📢',
         coalesce(nullif(left(trim(new.title), 120), ''), 'في عرض جديد مستنيك'),
         jsonb_build_object('route', '/', 'ad', new.id)
    from public.members m
   where m.pin_hash is not null
     and (m.banned_until is null or m.banned_until <= now())
     and m.phone is distinct from new.owner_phone
     and not exists (select 1 from public.follows f
                      where f.advertiser_phone = new.owner_phone and f.follower_phone = m.phone);
  return null;
end;
$$;

drop trigger if exists ads_tell_everyone on public.ads;
create trigger ads_tell_everyone
  after insert or update of status on public.ads
  for each row execute function public._ads_tell_everyone();

-- ---------------------------------------------------------------------
-- 4. Privileges: triggers only
-- ---------------------------------------------------------------------

revoke execute on function public._push_policy(), public._ads_tell_everyone()
from public, anon, authenticated;

-- =====================================================================
-- Migration 35: notifications v2 (the bell next to «ميلادي»).
--   member_notification_prefs: which kinds reach the phone, and quiet hours (Cairo time).
--     Muting only stops the push; everything still shows under the bell.
--     During quiet hours the push waits (push_at) and is sent when they end.
--   _notif_category(): follows / draws / points / offers / birthday / system (always on).
--   my_notifications(): same arguments; each item adds `category`, and follow notices add the
--     follower's card (`actor`) so the page can show the photo and «تابعه برضه».
--   _notify_followers(): marks the advertiser's offers (data.offer) so they can be muted.
-- Re-runnable; nothing is renamed or removed (HANDOFF §0 rule 6).
-- =====================================================================

create table if not exists public.member_notification_prefs (
  phone      text primary key,
  muted      text[]   not null default '{}',
  quiet_on   boolean  not null default false,
  quiet_from smallint not null default 1380 check (quiet_from between 0 and 1439),  -- 23:00
  quiet_to   smallint not null default 480  check (quiet_to between 0 and 1439),    -- 08:00
  updated_at timestamptz not null default now()
);
alter table public.member_notification_prefs enable row level security;
drop policy if exists "member_notification_prefs: admin all" on public.member_notification_prefs;
create policy "member_notification_prefs: admin all" on public.member_notification_prefs
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

create or replace function public._notif_category(p_kind text, p_data jsonb)
returns text
language sql
immutable
set search_path = public
as $$
  select case
    when coalesce(p_data, '{}'::jsonb) ? 'follow' then 'follows'
    when p_kind = 'draw_win' then 'system'
    when p_kind like 'draw\_%' then 'draws'
    when p_kind = 'points' then 'points'
    when p_kind = 'ad_new' or coalesce(p_data, '{}'::jsonb) ? 'offer' then 'offers'
    when coalesce(p_data, '{}'::jsonb) ?| array['greeting', 'reminder', 'birthday'] then 'birthday'
    else 'system'
  end;
$$;

-- Runs after user_notifications_push_policy (triggers fire in name order).
create or replace function public._notification_prefs()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_p   public.member_notification_prefs;
  v_now timestamp := now() at time zone 'Africa/Cairo';
  v_min int;
  v_end timestamptz;
begin
  if not new.push then
    return new;
  end if;
  select * into v_p from public.member_notification_prefs p where p.phone = new.phone;
  if not found then
    return new;
  end if;
  if public._notif_category(new.kind, new.data) = any (v_p.muted) then
    new.push := false;
    return new;
  end if;
  if v_p.quiet_on and v_p.quiet_from <> v_p.quiet_to then
    v_min := extract(hour from v_now)::int * 60 + extract(minute from v_now)::int;
    if (v_p.quiet_from < v_p.quiet_to and v_min >= v_p.quiet_from and v_min < v_p.quiet_to)
       or (v_p.quiet_from > v_p.quiet_to and (v_min >= v_p.quiet_from or v_min < v_p.quiet_to)) then
      v_end := ((v_now::date + case when v_min < v_p.quiet_to then 0 else 1 end)
                + make_interval(mins => v_p.quiet_to)) at time zone 'Africa/Cairo';
      new.push_at := greatest(coalesce(new.push_at, v_end), v_end);
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists user_notifications_quiet_prefs on public.user_notifications;
create trigger user_notifications_quiet_prefs
  before insert on public.user_notifications
  for each row execute function public._notification_prefs();

create or replace function public.my_notification_prefs(p_phone text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_p public.member_notification_prefs;
begin
  perform public._require_me(p_phone);
  select * into v_p from public.member_notification_prefs p where p.phone = p_phone;
  return jsonb_build_object(
    'muted', to_jsonb(coalesce(v_p.muted, '{}'::text[])),
    'quiet_on', coalesce(v_p.quiet_on, false),
    'quiet_from', coalesce(v_p.quiet_from, 1380),
    'quiet_to', coalesce(v_p.quiet_to, 480));
end;
$$;

create or replace function public.set_notification_prefs(
  p_phone text, p_muted text[], p_quiet_on boolean, p_quiet_from integer, p_quiet_to integer)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public._require_me(p_phone);
  if p_quiet_from is null or p_quiet_to is null
     or p_quiet_from not between 0 and 1439 or p_quiet_to not between 0 and 1439 then
    raise exception 'الوقت مش صحيح';
  end if;
  insert into public.member_notification_prefs as p (phone, muted, quiet_on, quiet_from, quiet_to, updated_at)
  values (p_phone,
          coalesce((select array_agg(distinct x) from unnest(coalesce(p_muted, '{}')) x
                     where x in ('follows', 'draws', 'points', 'offers', 'birthday')), '{}'),
          coalesce(p_quiet_on, false), p_quiet_from, p_quiet_to, now())
  on conflict (phone) do update
     set muted = excluded.muted, quiet_on = excluded.quiet_on, quiet_from = excluded.quiet_from,
         quiet_to = excluded.quiet_to, updated_at = now();
  return public.my_notification_prefs(p_phone);
end;
$$;

create or replace function public.my_notifications(p_phone text, p_limit integer default 50)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  perform public._require_me(p_phone);
  return jsonb_build_object(
    'unread', (select count(*) from public.user_notifications n where n.phone = p_phone and n.read_at is null),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', n.id, 'kind', n.kind, 'title', n.title, 'body', n.body, 'data', n.data,
               'created_at', n.created_at, 'read', n.read_at is not null,
               'category', public._notif_category(n.kind, n.data),
               'actor', case when n.data ? 'follow' then
                          (select public._member_card(p_phone, m.phone) from public.members m
                            where m.id::text = n.data ->> 'follow' and m.pin_hash is not null) end)
             order by n.created_at desc)
        from (select * from public.user_notifications u
               where u.phone = p_phone
               order by u.created_at desc
               limit least(greatest(1, coalesce(p_limit, 50)), 200)) n), '[]'::jsonb));
end;
$$;

create or replace function public._notify_followers(p_owner text, p_title text, p_body text, p_route text)
returns void
language sql
security definer
set search_path = public
as $$
  insert into public.user_notifications (phone, kind, title, body, data)
  select f.follower_phone, 'system', p_title, p_body, jsonb_build_object('route', p_route, 'offer', true)
    from public.follows f where f.advertiser_phone = p_owner;
$$;

create or replace function public._erase_member(p_phone text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from public.member_sessions    where phone = p_phone;
  delete from public.push_tokens        where phone = p_phone;
  delete from public.user_notifications where phone = p_phone;
  delete from public.daily_checkins     where phone = p_phone;
  delete from public.presence_days      where phone = p_phone;
  delete from public.birthday_gifts     where phone = p_phone;
  delete from public.birthday_cheers    where phone = p_phone;
  delete from public.challenge_awards   where phone = p_phone;
  delete from public.streak_freezes     where phone = p_phone;
  delete from public.birthday_wishes    where phone = p_phone;
  delete from public.points_ledger      where phone = p_phone;
  delete from public.member_follows     where follower = p_phone or followee = p_phone;
  delete from public.member_blocks      where blocker = p_phone or blocked = p_phone;
  delete from public.follow_notices     where follower = p_phone or followee = p_phone;
  delete from public.member_notification_prefs where phone = p_phone;
  delete from public.device_uses        where phone = p_phone;
  delete from public.follows            where follower_phone = p_phone or advertiser_phone = p_phone;
  delete from public.coupon_redemptions where phone = p_phone;
  delete from public.coupons            where owner_phone = p_phone;
  delete from public.ads                where owner_phone = p_phone;
  delete from public.ad_upload_tickets  where phone = p_phone;
  delete from public.reward_requests    where owner_phone = p_phone;
  update public.rewards set owner_phone = null where owner_phone = p_phone;
  delete from public.contacts           where owner_phone = p_phone;
  delete from public.ad_opens           where sharer_phone = p_phone;
  delete from public.referral_signups   where new_phone = p_phone or inviter_phone = p_phone;
  delete from public.draw_entries
   where phone = p_phone
     and round_id in (select r.id from public.draw_rounds r where r.status in ('open', 'counting'));
  delete from public.claims             where member_phone = p_phone;
  delete from public.members            where phone = p_phone;
end;
$$;


revoke execute on function public._notif_category(text, jsonb) from public, anon, authenticated;
revoke execute on function public._notification_prefs() from public, anon, authenticated;
revoke execute on function public.my_notification_prefs(text) from public, anon, authenticated;
grant execute on function public.my_notification_prefs(text) to anon, authenticated;
revoke execute on function public.set_notification_prefs(text, text[], boolean, integer, integer) from public, anon, authenticated;
grant execute on function public.set_notification_prefs(text, text[], boolean, integer, integer) to anon, authenticated;

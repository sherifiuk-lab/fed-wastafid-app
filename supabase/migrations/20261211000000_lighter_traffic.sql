-- =====================================================================
-- Lighter traffic (owner's request, 2026-12). Idempotent.
--
-- The app asked the server too much and too often (measured on the real functions: the ads
-- feed repeated the advertiser's photo once per ad, up to 39 KB per poll). With thousands of
-- members that exhausts the free plan long before the data does. This migration adds the
-- server side of the fix; old app versions keep working untouched (nothing is renamed or
-- removed, HANDOFF §0 rule 6):
--
--   1. ads_feed_v2() + advertiser_avatars(): the feed without photos, and the photos once per
--      advertiser. ads_feed() stays for old apps.
--   2. «أونلاين» by heartbeat instead of Realtime Presence: ping_online() once a minute, and
--      community_stats() gets an `online` number (old apps ignore the extra key). Presence
--      sent every join/leave to every connected member, which grows with the square of the
--      audience.
--   3. A new ad's push is spread over 2 minutes (push_at) so thousands of phones don't open
--      the app in the same second. push-dispatch (Edge Function) sends it when due; the old
--      version of the function ignores push_at and just sends at once.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Ads feed without the repeated photo, and the photos on their own
-- ---------------------------------------------------------------------

create or replace function public.ads_feed_v2()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', a.id, 'url', a.url, 'link', a.link, 'media_type', a.media_type,
           'title', a.title, 'description', a.description, 'expires_at', a.expires_at,
           'advertiser', case when m.phone is null then null else jsonb_build_object(
             'id', m.id, 'name', m.name, 'governorate', m.governorate,
             'has_avatar', m.avatar <> '') end)
         order by a.sort_order, a.created_at desc), '[]'::jsonb)
    from public.ads a
    left join public.members m on m.phone = a.owner_phone
   where a.status = 'published' and (a.expires_at is null or a.expires_at > now());
$$;

-- {advertiser id: photo} for up to 50 advertisers that have a live ad (photos that ads_feed()
-- already shows to everyone). The app asks once per advertiser and remembers the answer.
create or replace function public.advertiser_avatars(p_ids uuid[])
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(jsonb_object_agg(m.id::text, m.avatar), '{}'::jsonb)
    from public.members m
   where m.id = any ((coalesce(p_ids, '{}'::uuid[]))[1:50])
     and m.avatar <> ''
     and exists (select 1 from public.ads a
                  where a.owner_phone = m.phone and a.status = 'published');
$$;

-- ---------------------------------------------------------------------
-- 2. «أونلاين» by heartbeat
-- ---------------------------------------------------------------------

create table if not exists public.online_devices (
  device_id text        primary key,
  seen_at   timestamptz not null default now()
);
create index if not exists online_devices_seen_idx on public.online_devices (seen_at);
alter table public.online_devices enable row level security;
-- No policies: only ping_online() and community_stats() (security definer) touch it.

create or replace function public.ping_online(p_device text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if coalesce(p_device, '') !~ '^[A-Za-z0-9-]{8,64}$' then
    return;
  end if;
  insert into public.online_devices (device_id, seen_at) values (p_device, now())
  on conflict (device_id) do update set seen_at = excluded.seen_at;
  -- Housekeeping without a cron job: now and then drop devices gone for an hour.
  if random() < 0.02 then
    delete from public.online_devices where seen_at < now() - interval '1 hour';
  end if;
end;
$$;

-- Same three numbers as before, plus how many devices pinged in the last 2.5 minutes.
create or replace function public.community_stats()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
           'members', c.members, 'registered', c.registered, 'visitors', c.visits,
           'online', (select count(*) from public.online_devices o
                       where o.seen_at > now() - interval '150 seconds'))
    from public.community_counters c
   where c.id = 1;
$$;

-- ---------------------------------------------------------------------
-- 3. A new ad's push is spread over 2 minutes
-- ---------------------------------------------------------------------

alter table public.user_notifications add column if not exists push_at timestamptz;

-- Same rules as before (20261210000000_more_push.sql); ad_new also gets a random push_at.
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
  if new.push and new.kind = 'ad_new' then
    new.push_at := now() + random() * interval '2 minutes';
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------
-- 4. Privileges
-- ---------------------------------------------------------------------

revoke execute on function
  public.ads_feed_v2(),
  public.advertiser_avatars(uuid[]),
  public.ping_online(text),
  public.community_stats(),
  public._push_policy()
from public, anon, authenticated;

grant execute on function
  public.ads_feed_v2(),
  public.advertiser_avatars(uuid[]),
  public.ping_online(text),
  public.community_stats()
to anon, authenticated;

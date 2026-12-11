-- Stability (review of 11 Dec 2026): the public counters can no longer be hammered by one device.
-- record_visit and record_ad_view are callable by anyone without an account, and each call
-- updates a shared row (community_counters id = 1, ad_stats per ad). A script calling them in
-- a loop could pile up locks on those rows and slow the whole site, as on 11 Dec.
-- Now each network (IP) counts at most 60 visits and 120 ad views per minute; calls above that
-- return normally but are not counted (no error, nothing changes for the visitor).
-- The limits are wide because Egyptian mobile networks put many people behind one IP.
-- Undo: re-create record_visit and record_ad_view as in 20261205000000_advertisers.sql
--       (bodies as on 11 Dec 2026), then drop function public._rate_ok and table public.rate_hits.

-- Per-minute hit counts. UNLOGGED: fast, and losing it in a crash only resets the counts.
create unlogged table if not exists public.rate_hits (
  ip_hash text not null,
  kind    text not null,
  minute  timestamptz not null,
  hits    integer not null default 1,
  primary key (ip_hash, kind, minute)
);
alter table public.rate_hits enable row level security;
revoke all on public.rate_hits from anon, authenticated;

-- true while this network made at most p_cap calls of p_kind in the current minute.
create or replace function public._rate_ok(p_kind text, p_cap integer)
 returns boolean
 language plpgsql
 security definer
 set search_path to 'public', 'extensions'
as $function$
declare
  v_ip   text := public._ip_hash();
  v_hits integer;
begin
  -- Requests without an IP all share one hash: never limit them together.
  if v_ip = encode(extensions.digest('unknown:fw', 'sha256'), 'hex') then
    return true;
  end if;
  insert into public.rate_hits as r (ip_hash, kind, minute)
  values (v_ip, p_kind, date_trunc('minute', now()))
  on conflict (ip_hash, kind, minute) do update set hits = r.hits + 1
  returning r.hits into v_hits;
  -- Housekeeping without a cron job.
  if random() < 0.005 then
    delete from public.rate_hits where minute < now() - interval '10 minutes';
  end if;
  return v_hits <= p_cap;
end;
$function$;
revoke all on function public._rate_ok(text, integer) from public, anon, authenticated;

create or replace function public.record_visit()
 returns void
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
begin
  if not public._rate_ok('visit', 60) then
    return;
  end if;
  update public.community_counters set visits = visits + 1, updated_at = now() where id = 1;
end;
$function$;

create or replace function public.record_ad_view(p_ad_id uuid)
 returns void
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
begin
  if not public._rate_ok('ad_view', 120) then
    return;
  end if;
  insert into public.ad_stats (ad_id, views)
  select a.id, 1 from public.ads a
   where a.id = p_ad_id and a.status = 'published' and (a.expires_at is null or a.expires_at > now())
  on conflict (ad_id) do update set views = public.ad_stats.views + 1, updated_at = now();
end;
$function$;

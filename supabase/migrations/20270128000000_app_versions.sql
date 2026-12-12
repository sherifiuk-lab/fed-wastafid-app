-- Which version each device runs (12 Dec 2026): after a release we could not tell whether the
-- Android app had switched to the new live-update bundle, because the only place a version
-- was written was the error log. Now every device sends one small note when the app opens:
-- its bundle version (git commit), platform (android / ios / pwa / web) and, in the Android
-- app, the APK version name (1.0.6-site+push.n1). One row per device, updated in place.
-- No phone, name or token: a random device id (fw_device_id) and the member id when signed in.
-- Cheap by design: the app sends at most once a day per version; one upsert per call;
-- at most 30 calls per network per minute (_rate_ok); devices unseen for 60 days removed.
-- Read in the SQL editor:
--   select version, platform, app, count(*) devices, max(last_at) last_seen
--     from app_versions where last_at > now() - interval '7 days'
--    group by 1, 2, 3 order by last_seen desc;
-- Undo: drop function public.log_app_open(text, text, text, text);
--       drop table public.app_versions;

create table if not exists public.app_versions (
  device    text primary key,
  member_id uuid,
  version   text not null default '',
  platform  text not null default '',
  app       text not null default '',
  first_at  timestamptz not null default now(),
  last_at   timestamptz not null default now()
);
create index if not exists app_versions_last_at_idx on public.app_versions (last_at);
alter table public.app_versions enable row level security;
revoke all on public.app_versions from anon, authenticated;

create or replace function public.log_app_open(
  p_device text, p_version text, p_platform text, p_app text)
 returns void
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_phone text := public._session_phone();
begin
  if p_device is null or p_device !~ '^[A-Za-z0-9-]{8,80}$' then
    return;
  end if;
  if not public._rate_ok('app_open', 30) then
    return;
  end if;
  insert into public.app_versions as a (device, member_id, version, platform, app)
  values (
    p_device,
    (select m.id from public.members m where v_phone is not null and m.phone = v_phone),
    left(coalesce(p_version, ''), 40),
    left(coalesce(p_platform, ''), 20),
    left(coalesce(p_app, ''), 40))
  on conflict (device) do update
    set member_id = coalesce(excluded.member_id, a.member_id),
        version   = excluded.version,
        platform  = excluded.platform,
        app       = excluded.app,
        last_at   = now();
  -- Housekeeping without a cron job.
  if random() < 0.01 then
    delete from public.app_versions where last_at < now() - interval '60 days';
  end if;
end;
$function$;
revoke all on function public.log_app_open(text, text, text, text) from public;
grant execute on function public.log_app_open(text, text, text, text) to anon, authenticated;

-- Client error log (12 Dec 2026): members saw a white page on «شجرتي» and the app had no way
-- to tell us what broke on their phone. The app now sends a short report when a page crashes
-- or a script error happens: the message, the first lines of the stack, the page (#/tree),
-- the app version and platform. No phone number, name or token: only the member's id
-- (from the session) so one member's repeated errors can be grouped.
-- Cheap by design: one INSERT per report, at most 20 reports per network per minute
-- (_rate_ok, as record_visit), each field cut short, rows older than 14 days removed.
-- Read them in the SQL editor:
--   select at, page, message, count(*) over (partition by message) from client_errors order by at desc limit 50;
-- Undo: drop function public.log_client_error(text, text, text, text, text);
--       drop table public.client_errors;

create table if not exists public.client_errors (
  id        bigint generated always as identity primary key,
  at        timestamptz not null default now(),
  member_id uuid,
  page      text not null default '',
  message   text not null default '',
  stack     text not null default '',
  version   text not null default '',
  platform  text not null default ''
);
create index if not exists client_errors_at_idx on public.client_errors (at);
alter table public.client_errors enable row level security;
revoke all on public.client_errors from anon, authenticated;

create or replace function public.log_client_error(
  p_message text, p_stack text, p_page text, p_version text, p_platform text)
 returns void
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_phone text := public._session_phone();
begin
  if not public._rate_ok('client_error', 20) then
    return;
  end if;
  insert into public.client_errors (member_id, page, message, stack, version, platform)
  values (
    (select m.id from public.members m where v_phone is not null and m.phone = v_phone),
    left(coalesce(p_page, ''), 200),
    left(coalesce(p_message, ''), 500),
    left(coalesce(p_stack, ''), 2000),
    left(coalesce(p_version, ''), 40),
    left(coalesce(p_platform, ''), 20));
  -- Housekeeping without a cron job.
  if random() < 0.01 then
    delete from public.client_errors where at < now() - interval '14 days';
  end if;
end;
$function$;
revoke all on function public.log_client_error(text, text, text, text, text) from public;
grant execute on function public.log_client_error(text, text, text, text, text) to anon, authenticated;

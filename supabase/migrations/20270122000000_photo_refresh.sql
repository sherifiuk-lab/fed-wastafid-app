-- «حدّث صورتك» (owner request, 2026-12-12).
-- Photos saved before 20270119 avatar_hd exist only as the blurry 128px thumbnail (the original
-- was never kept), so the only fix is a new upload by the member.
--   my_photo_is_old(): true when I have a photo but no big copy. Home shows a small card then.
--   send_photo_refresh_notice(): one notice to those members, once ever, in the usual waves,
--     between 12:00 and 21:00 Cairo time. pg_cron calls it hourly; after it sends, the job
--     removes itself.
-- Re-runnable.

create table if not exists public.one_time_notices (
  key        text primary key,
  sent       integer not null default 0,
  created_at timestamptz not null default now()
);
alter table public.one_time_notices enable row level security;
drop policy if exists "one_time_notices: admin all" on public.one_time_notices;
create policy "one_time_notices: admin all" on public.one_time_notices
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

create or replace function public.my_photo_is_old(p_phone text)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  perform public._require_me(p_phone);
  return coalesce((select m.avatar <> '' and m.avatar_hd = ''
                     from public.members m where m.phone = p_phone), false);
end;
$$;

create or replace function public.send_photo_refresh_notice(p_force boolean default false)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_hour int := extract(hour from now() at time zone 'Africa/Cairo')::int;
  v_n    integer;
begin
  if not p_force and (v_hour < 12 or v_hour >= 21) then
    return 0;
  end if;
  insert into public.one_time_notices (key) values ('photo_refresh') on conflict (key) do nothing;
  if not found then
    return 0;
  end if;
  insert into public.user_notifications (phone, kind, title, body, data, push_at)
  select w.phone, 'system', 'حدّث صورتك ✨',
         'صورتك الشخصية باينة مش واضحة. ارفعها تاني وهتظهر أوضح بكتير في بروفايلك.',
         jsonb_build_object('route', '/'),
         now() + public._wave_delay(w.n, w.total)
    from (select t.phone, row_number() over (order by t.n) as n, count(*) over () as total
            from public._wave_members(null) t
            join public.members m on m.phone = t.phone
           where m.avatar <> '' and m.avatar_hd = '') w;
  get diagnostics v_n = row_count;
  update public.one_time_notices set sent = v_n where key = 'photo_refresh';
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'fw-photo-refresh';
  end if;
  return v_n;
end;
$$;

revoke execute on function public.my_photo_is_old(text) from public, anon, authenticated;
grant execute on function public.my_photo_is_old(text) to anon, authenticated;
revoke execute on function public.send_photo_refresh_notice(boolean) from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron')
     and not exists (select 1 from public.one_time_notices where key = 'photo_refresh') then
    perform cron.schedule('fw-photo-refresh', '7 * * * *', 'select public.send_photo_refresh_notice()');
  end if;
end $$;

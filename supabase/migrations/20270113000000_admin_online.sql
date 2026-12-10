-- «أونلاين دلوقتي» in the admin (owner request, 2026-12-10).
-- Who is using the app right now, from the time counter the app already sends (activity_days:
-- every couple of minutes while the member is really using it). No new tracking.
--   * admin_online_members: members active in the last few minutes (name, governorate, last
--     seen, the fields the member menu needs) and the number of visitors without an account.
--   * admin_member_avatars: their photos, asked once per member (photos are not in the list,
--     so refreshing it every minute stays light).
--   * admin_notify_member: a notice (and push) to one member.
-- Admins only. Re-runnable.

create or replace function public.admin_online_members(p_minutes integer default 5)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_since timestamptz := now() - make_interval(mins => least(60, greatest(1, coalesce(p_minutes, 5))));
  v_rows  jsonb;
  v_count integer;
begin
  if not public.is_admin() then
    raise exception 'لا تملك صلاحية تنفيذ هذه العملية';
  end if;

  with seen as (
    -- Yesterday's row too: just after midnight (Cairo) the last ping may still be there.
    select a.phone, max(a.last_ping_at) as last_seen
      from public.activity_days a
     where a.day >= public._cairo_today() - 1 and a.last_ping_at >= v_since
     group by a.phone
     order by last_seen desc
     limit 500
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', m.id, 'name', m.name, 'phone', m.phone,
           'governorate', m.governorate, 'has_avatar', m.avatar <> '',
           'last_seen', s.last_seen, 'registered_at', m.registered_at,
           'points', m.points, 'invited_by', m.invited_by,
           'banned_until', case when m.banned_until > now() then m.banned_until end,
           'ban_reason', m.ban_reason)
         order by s.last_seen desc), '[]'::jsonb),
         count(*)
    into v_rows, v_count
    from seen s
    join public.members m on m.phone = s.phone;

  return jsonb_build_object(
    'members', v_rows,
    -- Devices with the app open minus the members above: people without an account (about).
    'visitors', greatest(0, (select count(*) from public.online_devices d
                              where d.seen_at >= now() - interval '2 minutes') - v_count),
    'minutes', least(60, greatest(1, coalesce(p_minutes, 5))));
end;
$$;

create or replace function public.admin_member_avatars(p_ids uuid[])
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
  return (select coalesce(jsonb_object_agg(m.id::text, m.avatar), '{}'::jsonb)
            from public.members m
           where m.id = any ((coalesce(p_ids, '{}'::uuid[]))[1:50])
             and m.avatar <> '');
end;
$$;

create or replace function public.admin_notify_member(p_phone text, p_title text, p_body text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_title text := left(trim(coalesce(p_title, '')), 80);
  v_body  text := left(trim(coalesce(p_body, '')), 300);
begin
  if not public.is_admin() then
    raise exception 'لا تملك صلاحية تنفيذ هذه العملية';
  end if;
  if v_title = '' then
    raise exception 'اكتب عنوان للإشعار';
  end if;
  if not exists (select 1 from public.members m where m.phone = p_phone) then
    raise exception 'العضو ده مش موجود';
  end if;
  perform public._notify(p_phone, 'system', v_title, v_body,
                         jsonb_build_object('route', '/notifications'), true);
  return true;
end;
$$;

do $$
declare
  f text;
begin
  foreach f in array array['admin_online_members(integer)', 'admin_member_avatars(uuid[])',
                           'admin_notify_member(text, text, text)'] loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

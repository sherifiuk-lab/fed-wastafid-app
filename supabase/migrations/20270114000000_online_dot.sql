-- Green «online» dot on profile photos (owner request, 2026-12-10).
-- Every member sees who is using the app right now (the last 5 minutes), followed or not.
--   * Delivered with the one time ping (activity_ping_v2, every couple of minutes): no extra
--     request. Visitors without an account do not ping, so they see no dots.
--   * «أظهر إني أونلاين» (members.show_online, on by default): a member who switches it off is
--     never shown, and does not see others either (like WhatsApp).
-- Re-runnable.

alter table public.members add column if not exists show_online boolean not null default true;

-- Ids of members using the app now, as a viewer may see them.
create or replace function public._online_member_ids(p_viewer text)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select case
    when not coalesce((select m.show_online from public.members m where m.phone = p_viewer), false)
      then '[]'::jsonb
    else coalesce((
      select jsonb_agg(o.id)
        from (select m.id
                from public.activity_days a
                join public.members m on m.phone = a.phone
               where a.day >= public._cairo_today() - 1
                 and a.last_ping_at >= now() - interval '5 minutes'
                 and m.show_online
                 and (m.banned_until is null or m.banned_until <= now())
               group by m.id
               limit 1000) o), '[]'::jsonb)
  end;
$$;

-- The one time ping, plus who is online now (see 20270111000000_one_time_counter.sql).
create or replace function public.activity_ping_v2(
  p_phone text, p_device text, p_app integer, p_ad integer)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_level    jsonb;
  v_presence jsonb;
  v_credit   integer;
begin
  perform public._require_me(p_phone);
  v_level := public.activity_ping(p_phone, p_device, p_app, p_ad);

  if (v_level ->> 'ok')::boolean then
    v_credit := coalesce((v_level ->> 'credited')::integer, 0);
  elsif v_level ->> 'reason' = 'disabled' then
    -- Levels are off: «ميلادي» checks the time itself, as before.
    v_credit := least(360, greatest(0, coalesce(p_app, 0)));
  else
    v_credit := null;
  end if;

  if v_credit is null then
    v_presence := jsonb_build_object('ok', false, 'reason', 'device');
  else
    v_presence := public.presence_ping(p_phone, v_credit, p_device);
  end if;

  return v_level || jsonb_build_object('presence', v_presence,
                                       'online', public._online_member_ids(p_phone));
end;
$$;

-- «أظهر إني أونلاين» in «تعديل البروفايل».
create or replace function public.set_show_online(p_phone text, p_on boolean)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public._require_me(p_phone);
  update public.members set show_online = coalesce(p_on, true) where phone = p_phone;
  return coalesce(p_on, true);
end;
$$;

-- The profile extras now include the choice (same name and argument, one more field).
create or replace function public.my_profile(p_phone text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  perform public._require_me(p_phone);
  return (select jsonb_build_object('contact_whatsapp', m.contact_whatsapp,
                                    'hide_phone', m.hide_phone, 'links', m.links,
                                    'show_online', m.show_online)
            from public.members m where m.phone = p_phone);
end;
$$;

revoke execute on function public._online_member_ids(text) from public, anon, authenticated;
do $$
declare
  f text;
begin
  foreach f in array array['activity_ping_v2(text, text, integer, integer)',
                           'set_show_online(text, boolean)', 'my_profile(text)'] loop
    execute format('revoke execute on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to anon, authenticated', f);
  end loop;
end $$;

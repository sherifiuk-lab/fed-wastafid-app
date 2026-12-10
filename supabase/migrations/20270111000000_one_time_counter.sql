-- One time counter (refinement item 3).
-- The app used to send its time twice: presence_ping for «ميلادي» and activity_ping for «مستواك»,
-- each with its own idle rule, batch size and device rule. Now it sends one ping, activity_ping_v2:
--   * «مستواك» counts the time exactly as activity_ping does (same caps and device rules).
--   * «ميلادي» is credited with the seconds «مستواك» accepted (never more), through presence_ping,
--     so streaks, points, the freeze and the monthly challenge work unchanged.
--   * When levels are switched off, «ميلادي» keeps counting on its own rules.
--   * When «مستواك» refuses the device, «ميلادي» is not credited either.
-- presence_ping and activity_ping stay as they are for old app versions.
-- Re-runnable.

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

  return v_level || jsonb_build_object('presence', v_presence);
end;
$$;

revoke execute on function public.activity_ping_v2(text, text, integer, integer) from public, anon, authenticated;
grant execute on function public.activity_ping_v2(text, text, integer, integer) to anon, authenticated;

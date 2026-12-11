-- Live clocks (11 Dec 2026): the app shows counted time as hours:minutes:seconds that tick on
-- screen. The ticking is done on the device from its own counter (no polling, no realtime); the
-- server only has to say the 30-day total in whole seconds, since 'hours' is rounded to 0.1.
--   * _member_level (so my_level, activity_ping, activity_ping_v2): adds seconds, app_seconds,
--     ad_seconds next to hours, app_hours, ad_hours.
--   * my_wallet: adds seconds next to hours.
-- Nothing else changes: same counting, same rounding of hours, same levels and eligibility.
-- Both bodies are the live ones (checked against fed-prod) plus the new keys. Re-runnable.
-- Undo: re-run the two functions from 20270108000000_levels.sql and 20270109000000_monetize.sql.

create or replace function public._member_level(p_phone text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_app bigint;
  v_ad bigint;
  v_hours numeric;
  v_followers bigint;
  v_level integer;
begin
  -- The last 30 Cairo days, today included.
  select coalesce(sum(a.app_seconds), 0), coalesce(sum(a.ad_seconds), 0) into v_app, v_ad
    from public.activity_days a
   where a.phone = p_phone and a.day > public._cairo_today() - 30;
  v_hours := round((v_app + v_ad) / 3600.0, 1);
  select count(*) into v_followers from public.member_follows f where f.followee = p_phone;
  v_level := public._level_for(v_hours, v_followers);
  return jsonb_build_object(
    'level', public._level_card(v_level),
    'next', public._level_card((select min(l.level) from public.member_levels l
                                 where l.level > coalesce(v_level, 0))),
    'hours', v_hours,
    'app_hours', round(v_app / 3600.0, 1),
    'ad_hours', round(v_ad / 3600.0, 1),
    'seconds', v_app + v_ad,
    'app_seconds', v_app,
    'ad_seconds', v_ad,
    'followers', v_followers);
end;
$$;

create or replace function public.my_wallet(p_phone text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  r jsonb := public._monetize_rules();
  v_level jsonb;
  v_points integer;
  v_hours numeric;
  v_followers bigint;
  v_total bigint;
  v_paid bigint;
  v_ready bigint;
  v_pending bigint;
  v_prof public.wallet_profiles;
  v_month bigint;
begin
  perform public._require_me(p_phone);
  v_level := public._member_level(p_phone);
  v_points := public._convertible_points(p_phone);
  v_hours := (v_level ->> 'hours')::numeric;
  v_followers := (v_level ->> 'followers')::bigint;
  select coalesce(sum(t.amount) filter (where t.kind = 'convert'), 0),
         coalesce(sum(t.amount) filter (where t.kind = 'withdraw'), 0),
         coalesce(sum(t.amount) filter (where t.kind = 'convert' and t.available_at <= now()), 0)
    into v_total, v_paid, v_ready
    from public.wallet_tx t where t.phone = p_phone;
  select coalesce(sum(p.amount), 0) into v_pending
    from public.payout_requests p where p.phone = p_phone and p.status = 'pending';
  select * into v_prof from public.wallet_profiles w where w.phone = p_phone;
  select coalesce(sum(t.amount), 0) into v_month
    from public.wallet_tx t where t.kind = 'convert' and t.created_at >= public._cairo_month_start();

  return jsonb_build_object(
    'rules', r,
    'points', v_points,
    'balance_points', (select m.points from public.members m where m.phone = p_phone),
    'hours', v_hours,
    'seconds', (v_level ->> 'seconds')::bigint,
    'followers', v_followers,
    'level', v_level -> 'level',
    'eligible', v_points >= (r ->> 'min_points')::int and v_hours >= (r ->> 'min_hours')::numeric
                and v_followers >= (r ->> 'min_followers')::int,
    'blocks', floor(v_points / (r ->> 'block_points')::numeric)::int,
    'budget_left', greatest(0, (r ->> 'month_budget')::bigint - v_month),
    'balance', v_total - v_paid,
    'available', greatest(0, v_ready - v_paid - v_pending),
    'pending', v_pending,
    'locked', (select coalesce(jsonb_agg(jsonb_build_object('amount', t.amount, 'at', t.available_at)
                                           order by t.available_at), '[]'::jsonb)
                 from public.wallet_tx t
                where t.phone = p_phone and t.kind = 'convert' and t.available_at > now()),
    'profile', case when v_prof.phone is null then null else jsonb_build_object(
                 'full_name', v_prof.full_name, 'method', v_prof.method, 'account', v_prof.account,
                 'national_id', '••••' || right(v_prof.national_id, 4)) end,
    'history', (select coalesce(jsonb_agg(x order by x ->> 'at' desc), '[]'::jsonb) from (
                  select jsonb_build_object('kind', 'convert', 'points', t.points, 'amount', t.amount,
                                            'at', t.created_at, 'available_at', t.available_at) as x
                    from public.wallet_tx t where t.phone = p_phone and t.kind = 'convert'
                  union all
                  select jsonb_build_object('kind', 'payout', 'status', p.status, 'amount', p.amount,
                                            'method', p.method, 'note', p.note, 'at', p.created_at)
                    from public.payout_requests p where p.phone = p_phone) h));
end;
$$;

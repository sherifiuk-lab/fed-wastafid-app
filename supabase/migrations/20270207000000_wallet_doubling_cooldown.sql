-- Each conversion makes the next one harder, and adds a cooldown between conversions.
--  * After a member's first conversion, they cannot convert again for monetize_cooldown_days
--    (default 28) counted from their last conversion.
--  * The admin's minimums (points, hours, followers) double with every conversion the member
--    already made: 1x for the first, 2x for the second, 4x for the third, and so on.
-- my_wallet returns the member's own (doubled) minimums in 'rules', so the app shows them as is.

-- The member's personal rules: the admin's rules with the minimums doubled per past conversion.
create or replace function public._member_monetize_rules(p_phone text)
returns jsonb
language plpgsql
stable security definer
set search_path to 'public'
as $$
declare
  r jsonb := public._monetize_rules();
  v_count integer;
  v_last timestamptz;
  v_factor bigint;
  v_cooldown integer := least(365, greatest(0, public._setting_int('monetize_cooldown_days', 28)));
begin
  select count(*), max(t.created_at) into v_count, v_last
    from public.wallet_tx t where t.phone = p_phone and t.kind = 'convert';
  -- 2^n, capped so the numbers stay sane (2^20 is already out of reach).
  v_factor := power(2, least(v_count, 20))::bigint;
  return r || jsonb_build_object(
    'base_min_points', (r ->> 'min_points')::bigint,
    'base_min_hours', (r ->> 'min_hours')::bigint,
    'base_min_followers', (r ->> 'min_followers')::bigint,
    'min_points', (r ->> 'min_points')::bigint * v_factor,
    'min_hours', (r ->> 'min_hours')::bigint * v_factor,
    'min_followers', (r ->> 'min_followers')::bigint * v_factor,
    'factor', v_factor,
    'conversions', v_count,
    'cooldown_days', v_cooldown,
    'next_convert_at', case when v_last is null then null
                            else v_last + make_interval(days => v_cooldown) end);
end;
$$;
revoke all on function public._member_monetize_rules(text) from public, anon, authenticated;

create or replace function public.my_wallet(p_phone text)
returns jsonb
language plpgsql
stable security definer
set search_path to 'public'
as $$
declare
  r jsonb;
  -- Money unlocks at the earlier of: the date stored at conversion, or conversion + current wait_days.
  -- So lowering wait_days releases money already waiting; raising it never delays it.
  v_wait interval;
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
  v_next timestamptz;
begin
  perform public._require_me(p_phone);
  r := public._member_monetize_rules(p_phone);
  v_wait := make_interval(days => (r ->> 'wait_days')::int);
  v_next := (r ->> 'next_convert_at')::timestamptz;
  v_level := public._member_level(p_phone);
  v_points := public._convertible_points(p_phone);
  v_hours := (v_level ->> 'hours')::numeric;
  v_followers := (v_level ->> 'followers')::bigint;
  select coalesce(sum(t.amount) filter (where t.kind = 'convert'), 0),
         coalesce(sum(t.amount) filter (where t.kind = 'withdraw'), 0),
         coalesce(sum(t.amount) filter (where t.kind = 'convert'
                                          and least(t.available_at, t.created_at + v_wait) <= now()), 0)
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
    'next_convert_at', case when v_next > now() then v_next end,
    'eligible', v_points >= (r ->> 'min_points')::bigint and v_hours >= (r ->> 'min_hours')::numeric
                and v_followers >= (r ->> 'min_followers')::bigint
                and (v_next is null or v_next <= now()),
    'blocks', floor(v_points / (r ->> 'block_points')::numeric)::int,
    'budget_left', greatest(0, (r ->> 'month_budget')::bigint - v_month),
    'balance', v_total - v_paid,
    'available', greatest(0, v_ready - v_paid - v_pending),
    'pending', v_pending,
    'locked', (select coalesce(jsonb_agg(jsonb_build_object('amount', x.amount, 'at', x.unlock_at)
                                           order by x.unlock_at), '[]'::jsonb)
                 from (select t.amount, least(t.available_at, t.created_at + v_wait) as unlock_at
                         from public.wallet_tx t
                        where t.phone = p_phone and t.kind = 'convert') x
                where x.unlock_at > now()),
    'profile', case when v_prof.phone is null then null else jsonb_build_object(
                 'full_name', v_prof.full_name, 'method', v_prof.method, 'account', v_prof.account,
                 'national_id', '••••' || right(v_prof.national_id, 4)) end,
    'history', (select coalesce(jsonb_agg(x order by x ->> 'at' desc), '[]'::jsonb) from (
                  select jsonb_build_object('kind', 'convert', 'points', t.points, 'amount', t.amount,
                                            'at', t.created_at,
                                            'available_at', least(t.available_at, t.created_at + v_wait)) as x
                    from public.wallet_tx t where t.phone = p_phone and t.kind = 'convert'
                  union all
                  select jsonb_build_object('kind', 'payout', 'status', p.status, 'amount', p.amount,
                                            'method', p.method, 'note', p.note, 'at', p.created_at)
                    from public.payout_requests p where p.phone = p_phone) h));
end;
$$;

create or replace function public.wallet_convert(p_phone text)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  r jsonb := public._monetize_rules();
  w jsonb;
  v_blocks integer;
  v_points integer;
  v_amount integer;
  v_month bigint;
  v_next timestamptz;
begin
  perform public._require_me(p_phone);
  if not (r ->> 'enabled')::boolean then
    raise exception 'تحقيق الربح متوقف دلوقتي' using errcode = '22023';
  end if;
  -- One conversion at a time per member.
  perform 1 from public.members m where m.phone = p_phone for update;
  w := public.my_wallet(p_phone);
  v_next := (w ->> 'next_convert_at')::timestamptz;
  if v_next is not null and v_next > now() then
    raise exception 'التحويل الجاي متاح يوم %',
      to_char(v_next at time zone 'Africa/Cairo', 'YYYY/MM/DD') using errcode = '22023';
  end if;
  if not (w ->> 'eligible')::boolean then
    raise exception 'لسه ماكملتش شروط تحقيق الربح' using errcode = '22023';
  end if;
  v_blocks := (w ->> 'blocks')::int;
  -- The monthly budget for everyone (locked so two members cannot pass it together).
  perform pg_advisory_xact_lock(hashtext('fw_monetize_budget'));
  select coalesce(sum(t.amount), 0) into v_month
    from public.wallet_tx t where t.kind = 'convert' and t.created_at >= public._cairo_month_start();
  v_blocks := least(v_blocks,
                    floor(greatest(0, (r ->> 'month_budget')::bigint - v_month)
                          / (r ->> 'block_piasters')::numeric)::int);
  if v_blocks < 1 then
    if (w ->> 'blocks')::int >= 1 then
      raise exception 'ميزانية الشهر خلصت، جرّب أول الشهر الجاي' using errcode = '22023';
    end if;
    raise exception 'نقاطك لسه أقل من أول جزء' using errcode = '22023';
  end if;
  v_points := v_blocks * (r ->> 'block_points')::int;
  v_amount := v_blocks * (r ->> 'block_piasters')::int;

  perform set_config('fw.points_reason', 'cashout', true);
  update public.members set points = points - v_points where phone = p_phone and points >= v_points;
  if not found then
    raise exception 'رصيد النقاط مش كفاية' using errcode = '22023';
  end if;
  perform set_config('fw.points_reason', '', true);
  insert into public.wallet_tx (phone, kind, points, amount, available_at)
  values (p_phone, 'convert', v_points, v_amount, now() + make_interval(days => (r ->> 'wait_days')::int));
  return public.my_wallet(p_phone);
end;
$$;

insert into public.settings (key, value) values ('monetize_cooldown_days', to_jsonb(28))
on conflict (key) do nothing;

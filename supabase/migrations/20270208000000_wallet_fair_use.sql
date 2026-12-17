-- «سياسة الاستخدام العادل للميزانية»: keeps the monthly budget from being drained fast or by a few.
--  1. The doubled minimums stop at a reasonable ceiling (admin settings):
--       monetize_max_hours (90 = 3 h a day for 30 days), monetize_max_points (560 = 20 a day
--       for 28 days), monetize_max_followers (100). 0 means no ceiling.
--  2. One member gets at most monetize_person_month_cap piasters a Cairo month (10000 = 100 EGP).
--  3. The month's budget opens day by day: by day d of an n-day month, at most budget * d / n
--     has been converted in total; what is not used rolls over to the next days.
--  Conversions are counted from monetize_count_from (a 'YYYY-MM-DD' setting; unset = all of them).

create or replace function public._monetize_rules()
returns jsonb
language sql
stable security definer
set search_path to 'public'
as $$
  select jsonb_build_object(
    'enabled', public._setting_int('monetize_enabled', 0) = 1,
    'block_points', greatest(100, public._setting_int('monetize_block_points', 10000)),
    'block_piasters', greatest(100, public._setting_int('monetize_block_piasters', 10000)),
    'min_points', greatest(0, public._setting_int('monetize_min_points', 10000)),
    'min_hours', greatest(0, public._setting_int('monetize_min_hours', 50)),
    'min_followers', greatest(0, public._setting_int('monetize_min_followers', 50)),
    'wait_days', least(90, greatest(0, public._setting_int('monetize_wait_days', 28))),
    'month_budget', greatest(0, public._setting_int('monetize_month_budget', 500000)),
    'cooldown_days', least(365, greatest(0, public._setting_int('monetize_cooldown_days', 28))),
    'max_hours', least(720, greatest(0, public._setting_int('monetize_max_hours', 90))),
    'max_points', greatest(0, public._setting_int('monetize_max_points', 560)),
    'max_followers', greatest(0, public._setting_int('monetize_max_followers', 100)),
    'person_month_cap', greatest(0, public._setting_int('monetize_person_month_cap', 10000)));
$$;

-- The member's own rules: the minimums doubled per past conversion, up to the ceilings.
create or replace function public._member_monetize_rules(p_phone text)
returns jsonb
language plpgsql
stable security definer
set search_path to 'public'
as $$
declare
  r jsonb := public._monetize_rules();
  v_from timestamptz;
  v_count integer;
  v_last timestamptz;
  v_factor bigint;
  v_cooldown integer := (r ->> 'cooldown_days')::int;
begin
  select ((s.value #>> '{}')::date)::timestamp at time zone 'Africa/Cairo' into v_from
    from public.settings s
   where s.key = 'monetize_count_from' and (s.value #>> '{}') ~ '^\d{4}-\d{2}-\d{2}$';
  select count(*), max(t.created_at) into v_count, v_last
    from public.wallet_tx t
   where t.phone = p_phone and t.kind = 'convert' and t.created_at >= coalesce(v_from, '-infinity');
  v_factor := power(2, least(v_count, 20))::bigint;
  return r || jsonb_build_object(
    'base_min_points', (r ->> 'min_points')::bigint,
    'base_min_hours', (r ->> 'min_hours')::bigint,
    'base_min_followers', (r ->> 'min_followers')::bigint,
    'min_points', public._doubled((r ->> 'min_points')::bigint, v_factor, (r ->> 'max_points')::bigint),
    'min_hours', public._doubled((r ->> 'min_hours')::bigint, v_factor, (r ->> 'max_hours')::bigint),
    'min_followers', public._doubled((r ->> 'min_followers')::bigint, v_factor,
                                     (r ->> 'max_followers')::bigint),
    'factor', v_factor,
    'conversions', v_count,
    'next_convert_at', case when v_last is null then null
                            else v_last + make_interval(days => v_cooldown) end);
end;
$$;

-- base * factor, but never above the ceiling (0 = none), and never below base itself.
create or replace function public._doubled(p_base bigint, p_factor bigint, p_cap bigint)
returns bigint
language sql
immutable
as $$
  select case when p_cap > 0 then least(p_base * p_factor, greatest(p_base, p_cap))
              else p_base * p_factor end;
$$;

-- What is still open to convert, in piasters: for this member this month, for everyone up to today,
-- and for everyone this month.
create or replace function public._monetize_room(p_phone text)
returns jsonb
language plpgsql
stable security definer
set search_path to 'public'
as $$
declare
  r jsonb := public._monetize_rules();
  v_today date := public._cairo_today();
  v_dom integer := extract(day from v_today)::int;
  v_dim integer := extract(day from (date_trunc('month', v_today) + interval '1 month - 1 day'))::int;
  v_month bigint;
  v_mine bigint;
  v_budget bigint := (r ->> 'month_budget')::bigint;
  v_cap bigint := (r ->> 'person_month_cap')::bigint;
begin
  select coalesce(sum(t.amount), 0), coalesce(sum(t.amount) filter (where t.phone = p_phone), 0)
    into v_month, v_mine
    from public.wallet_tx t where t.kind = 'convert' and t.created_at >= public._cairo_month_start();
  return jsonb_build_object(
    'month_left', greatest(0, v_budget - v_month),
    'today_left', greatest(0, floor(v_budget * v_dom / v_dim::numeric)::bigint - v_month),
    'person_left', case when v_cap > 0 then greatest(0, v_cap - v_mine) else greatest(0, v_budget - v_month) end,
    'person_month', v_mine);
end;
$$;

revoke all on function public._member_monetize_rules(text) from public, anon, authenticated;
revoke all on function public._monetize_room(text) from public, anon, authenticated;
revoke all on function public._doubled(bigint, bigint, bigint) from public, anon, authenticated;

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
  v_next timestamptz;
  v_room jsonb;
  v_raw integer;
  v_blocks integer;
  v_bp numeric;
begin
  perform public._require_me(p_phone);
  r := public._member_monetize_rules(p_phone);
  v_wait := make_interval(days => (r ->> 'wait_days')::int);
  v_next := (r ->> 'next_convert_at')::timestamptz;
  v_level := public._member_level(p_phone);
  v_points := public._convertible_points(p_phone);
  v_hours := (v_level ->> 'hours')::numeric;
  v_followers := (v_level ->> 'followers')::bigint;
  v_room := public._monetize_room(p_phone);
  v_bp := (r ->> 'block_piasters')::numeric;
  v_raw := floor(v_points / (r ->> 'block_points')::numeric)::int;
  v_blocks := least(v_raw,
                    floor((v_room ->> 'person_left')::bigint / v_bp)::int,
                    floor((v_room ->> 'today_left')::bigint / v_bp)::int);
  select coalesce(sum(t.amount) filter (where t.kind = 'convert'), 0),
         coalesce(sum(t.amount) filter (where t.kind = 'withdraw'), 0),
         coalesce(sum(t.amount) filter (where t.kind = 'convert'
                                          and least(t.available_at, t.created_at + v_wait) <= now()), 0)
    into v_total, v_paid, v_ready
    from public.wallet_tx t where t.phone = p_phone;
  select coalesce(sum(p.amount), 0) into v_pending
    from public.payout_requests p where p.phone = p_phone and p.status = 'pending';
  select * into v_prof from public.wallet_profiles w where w.phone = p_phone;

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
    'blocks', v_blocks,
    'point_blocks', v_raw,
    -- Why fewer blocks than the points allow: 'person' (monthly share) or 'today' (daily share).
    'limit', case when v_raw > v_blocks then
                    case when (v_room ->> 'person_left')::bigint <= (v_room ->> 'today_left')::bigint
                         then 'person' else 'today' end end,
    'person_left', (v_room ->> 'person_left')::bigint,
    'today_left', (v_room ->> 'today_left')::bigint,
    'budget_left', (v_room ->> 'month_left')::bigint,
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
  v_room jsonb;
  v_raw integer;
  v_blocks integer;
  v_bp integer := (r ->> 'block_piasters')::int;
  v_points integer;
  v_amount integer;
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
  v_raw := (w ->> 'point_blocks')::int;
  if v_raw < 1 then
    raise exception 'نقاطك لسه أقل من أول جزء' using errcode = '22023';
  end if;
  -- The budget for everyone (locked so two members cannot pass it together).
  perform pg_advisory_xact_lock(hashtext('fw_monetize_budget'));
  v_room := public._monetize_room(p_phone);
  v_blocks := least(v_raw,
                    floor((v_room ->> 'person_left')::bigint / v_bp::numeric)::int,
                    floor((v_room ->> 'today_left')::bigint / v_bp::numeric)::int);
  if v_blocks < 1 then
    if (v_room ->> 'month_left')::bigint < v_bp then
      raise exception 'ميزانية الشهر خلصت، جرّب أول الشهر الجاي' using errcode = '22023';
    elsif (v_room ->> 'person_left')::bigint < v_bp then
      raise exception 'وصلت للحد الأقصى ليك الشهر ده حسب سياسة الاستخدام العادل للميزانية، جرّب أول الشهر الجاي'
        using errcode = '22023';
    end if;
    raise exception 'نصيب النهارده من الميزانية خلص حسب سياسة الاستخدام العادل، جرّب بكرة'
      using errcode = '22023';
  end if;
  v_points := v_blocks * (r ->> 'block_points')::int;
  v_amount := v_blocks * v_bp;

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

create or replace function public.admin_monetize_fair_settings(
  p_cooldown_days integer, p_max_hours integer, p_max_points integer, p_max_followers integer,
  p_person_month_cap integer)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  if not public.is_admin() then
    raise exception 'لا تملك صلاحية تنفيذ هذه العملية';
  end if;
  if coalesce(p_cooldown_days, -1) not between 0 and 365
     or coalesce(p_max_hours, -1) not between 0 and 720
     or coalesce(p_max_points, -1) not between 0 and 999999
     or coalesce(p_max_followers, -1) not between 0 and 100000
     or coalesce(p_person_month_cap, -1) not between 0 and 999999 then
    raise exception 'في رقم مش صح في الإعدادات' using errcode = '22023';
  end if;
  insert into public.settings (key, value) values
    ('monetize_cooldown_days', to_jsonb(p_cooldown_days)),
    ('monetize_max_hours', to_jsonb(p_max_hours)),
    ('monetize_max_points', to_jsonb(p_max_points)),
    ('monetize_max_followers', to_jsonb(p_max_followers)),
    ('monetize_person_month_cap', to_jsonb(p_person_month_cap))
  on conflict (key) do update set value = excluded.value;
  return public.admin_monetize();
end;
$$;
revoke all on function public.admin_monetize_fair_settings(integer, integer, integer, integer, integer)
  from public, anon;
grant execute on function public.admin_monetize_fair_settings(integer, integer, integer, integer, integer)
  to authenticated;

insert into public.settings (key, value) values
  ('monetize_cooldown_days', to_jsonb(28)),
  ('monetize_max_hours', to_jsonb(90)),
  ('monetize_max_points', to_jsonb(560)),
  ('monetize_max_followers', to_jsonb(100)),
  ('monetize_person_month_cap', to_jsonb(10000))
on conflict (key) do nothing;

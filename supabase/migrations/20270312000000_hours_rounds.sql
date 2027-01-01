-- Two changes the owner asked for. Re-runnable.
--
-- 1. «اكتمل العدد»: a draw takes no one after its number is reached. Who is in already stays.
--
-- 2. Each conversion opens a new round of hours. Until now the hours of «تحقيق الربح» were the
--    level's: the last 30 days, whatever was converted in between, so old hours also counted for the
--    doubled minimum.
--      * A round counts the time since the last conversion (at most the last 30 days of it). The
--        first round of a new member is the last 30 days, as before. Levels do not change.
--      * Once the hours are reached they stay reached for 30 days («حوّل قبل …»); while the member
--        may not convert yet (the days between conversions), those 30 days wait. After them the
--        hours are counted again as they are.
--      * Members from before: the hours they had on the day this started are kept for 60 days, for
--        their first and second conversions. From the third, every round starts from zero.
--      * A reminder seven days before the end and one on the day before, to who can convert or is
--        nearly there.

-- ---------------------------------------------------------------------
-- 1. Draws
-- ---------------------------------------------------------------------
-- A countdown may run before the number is reached (a host draws early), and the second round of a
-- broadcast (code_from > 0) starts with a minute for others to join: both still take people.
create or replace function public._draw_takes(p_round public.draw_rounds)
returns boolean language sql stable security definer set search_path = public as $$
  select p_round.status = 'open'
      or (p_round.status = 'counting' and p_round.draw_at > now()
          and (p_round.code_from > 0
               or (select count(*) from public.draw_entries e where e.round_id = p_round.id)
                  < p_round.min_participants));
$$;
revoke all on function public._draw_takes(public.draw_rounds) from public, anon, authenticated;

-- draw_join() of 20270311000000 with the check.
CREATE OR REPLACE FUNCTION public.draw_join(p_phone text, p_reward_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_round  public.draw_rounds;
  v_member public.members;
  v_count  integer;
  v_paid   integer := 0;
begin
  perform public._require_me(p_phone);

  v_round := public._ensure_round(p_reward_id);
  if v_round.id is null then
    raise exception 'الجايزة دي مش موجودة';
  end if;
  select * into v_round from public.draw_rounds r where r.id = v_round.id for update;

  if exists (select 1 from public.rewards w where w.id = p_reward_id and w.live_only)
     and not public._watching_prize(p_phone, p_reward_id) then
    raise exception 'الجايزة دي للبث بس: ادخل البث وانضم من جواه';
  end if;

  if v_round.status not in ('open', 'counting')
     or (v_round.status = 'counting' and v_round.draw_at <= now()) then
    raise exception 'السحب ده اتقفل، استنى الجولة الجاية';
  end if;
  if exists (select 1 from public.draw_entries e where e.round_id = v_round.id and e.phone = p_phone) then
    raise exception 'إنت منضم للسحب ده بالفعل';
  end if;
  if not public._draw_takes(v_round) then
    raise exception 'العدد اكتمل والانضمام اتقفل، استنى الجولة الجاية';
  end if;

  select * into v_member from public.members m where m.phone = p_phone for update;
  if v_member.points < v_round.points then
    raise exception 'نقاطك مش كفاية: محتاج % نقطة ومعاك %', v_round.points, v_member.points;
  end if;
  if v_round.deduct_points then
    v_paid := v_round.points;
    update public.members set points = points - v_paid where phone = p_phone;
  end if;
  insert into public.draw_entries (round_id, phone, name, points_paid)
  values (v_round.id, p_phone, v_member.name, v_paid);

  select count(*) into v_count from public.draw_entries e where e.round_id = v_round.id;
  if v_round.status = 'open' and v_count >= v_round.min_participants then
    update public.draw_rounds
       set status = 'counting', draw_at = now() + public._draw_countdown()
     where id = v_round.id;
    insert into public.admin_notifications (title, body)
    values ('اكتمل العدد: ' || v_round.reward_title,
            'السحب هيبدأ بعد 59 دقيقة (' || v_count || ' مشترك).');
  end if;

  select * into v_round from public.draw_rounds r where r.id = v_round.id;
  return jsonb_build_object('ok', true,
                            'points', v_member.points - v_paid,
                            'item', public._draw_item(v_round, p_phone));
end;
$function$;

-- _draw_item() of 20270311000000, saying whether it takes more.
CREATE OR REPLACE FUNCTION public._draw_item(p_round draw_rounds, p_me text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select jsonb_build_object(
    'reward_id', w.id, 'title', w.title, 'desc', w.description, 'points', w.points,
    'sponsor', coalesce(nullif(p_round.sponsor_name, ''), w.sponsor_name),
    'winners_count', p_round.winners_count, 'min', p_round.min_participants,
    'deduct', p_round.deduct_points,
    'live_only', w.live_only,
    'takes', public._draw_takes(p_round),
    'live_id', case when w.live_only and p_me is not null then
                 (select s.id from public.live_streams s
                   where s.reward_id = w.id and s.status = 'live' and public._live_visible(p_me, s.host)
                   order by s.started_at desc limit 1) end,
    'round_id', p_round.id, 'status', p_round.status,
    'countdown', p_round.countdown_minutes,
    'draw_at', p_round.draw_at, 'drawn_at', p_round.drawn_at,
    'results_until', p_round.drawn_at + public._draw_results_for(),
    'joined', (select count(*) from public.draw_entries e where e.round_id = p_round.id),
    'me_joined', p_me is not null
                 and exists (select 1 from public.draw_entries e
                              where e.round_id = p_round.id and e.phone = p_me),
    'wheel', coalesce((
        select jsonb_agg(jsonb_build_object('n', s.n, 'k', s.k) order by s.k)
          from (select array_to_string((regexp_split_to_array(trim(e.name), '\s+'))[1:2], ' ') as n,
                       left(md5(e.phone || p_round.id::text), 8) as k
                  from public.draw_entries e
                  left join public.draw_winners dw on dw.round_id = e.round_id and dw.phone = e.phone
                 where e.round_id = p_round.id
                 order by (dw.phone is not null) desc, md5(e.phone || p_round.id::text)
                 limit 200) s), '[]'::jsonb),
    'winners', coalesce((
        select jsonb_agg(jsonb_build_object(
                 'rank', dw.rank,
                 'name', array_to_string((regexp_split_to_array(trim(dw.name), '\s+'))[1:2], ' '),
                 'phone_hint', left(dw.phone, 3) || '•••••' || right(dw.phone, 3),
                 'k', left(md5(dw.phone || p_round.id::text), 8),
                 'me', p_me is not null and dw.phone = p_me)
               order by dw.rank)
          from public.draw_winners dw
         where dw.round_id = p_round.id), '[]'::jsonb))
  from public.rewards w
  where w.id = p_round.reward_id;
$function$;

-- ---------------------------------------------------------------------
-- 2. Rounds of hours
-- ---------------------------------------------------------------------
-- The hours of members from before, as they were on the day this started.
create table if not exists public.hours_kept (
  phone       text    primary key,
  seconds     bigint  not null,
  day         date    not null,
  -- Of `day`, already in `seconds`.
  day_seconds integer not null default 0,
  until_day   date    not null
);

-- Where each member's round stands.
create table if not exists public.hours_rounds (
  phone        text    primary key,
  -- Conversions before this round.
  round        integer not null default 0,
  -- The day of the last conversion, and what was counted of it before the conversion.
  base_day     date,
  base_seconds integer not null default 0,
  met_day      date,
  -- The last day the hours stay reached.
  until_day    date,
  told_week    boolean not null default false,
  told_last    boolean not null default false
);
create index if not exists hours_rounds_until_idx on public.hours_rounds (until_day);

do $$
declare
  t text;
begin
  foreach t in array array['hours_kept', 'hours_rounds'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "%s: admin all" on public.%I', t, t);
    execute format('create policy "%s: admin all" on public.%I for all to authenticated '
                   'using (public.is_admin()) with check (public.is_admin())', t, t);
    execute format('revoke all on public.%I from public, anon', t);
  end loop;
end $$;

-- Counted time from a day on (the last 30 days of it), less what belongs before it.
create or replace function public._seconds_since(p_phone text, p_from date, p_less integer)
returns bigint language sql stable security definer set search_path = public as $$
  select coalesce(sum(greatest(0, a.app_seconds + a.ad_seconds
                                  - case when a.day = p_from then coalesce(p_less, 0) else 0 end)), 0)::bigint
    from public.activity_days a
   where a.phone = p_phone and a.day > public._cairo_today() - 30
     and a.day >= coalesce(p_from, '-infinity'::date);
$$;

-- This member's round now: counts it, and writes down the day its hours are reached.
-- p_rules: _member_monetize_rules() of the member.
create or replace function public._hours_round(p_phone text, p_rules jsonb)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare
  v_today date := public._cairo_today();
  v_n integer := (p_rules ->> 'conversions')::int;
  v_need bigint := (p_rules ->> 'min_hours')::bigint * 3600;
  v_next date := ((p_rules ->> 'next_convert_at')::timestamptz at time zone 'Africa/Cairo')::date;
  v_r public.hours_rounds;
  v_k public.hours_kept;
  v_seconds bigint;
  v_met boolean;
begin
  select * into v_r from public.hours_rounds where phone = p_phone;
  if v_n <= 1 then
    select * into v_k from public.hours_kept where phone = p_phone and until_day >= v_today;
  end if;
  if v_k.phone is not null then
    -- What they had, and what came after it (after the conversion, if that was later).
    v_seconds := v_k.seconds
      + case when v_n > 0 and v_r.base_day >= v_k.day
             then public._seconds_since(p_phone, v_r.base_day, v_r.base_seconds)
             else public._seconds_since(p_phone, v_k.day, v_k.day_seconds) end;
  elsif v_n > 0 then
    v_seconds := public._seconds_since(p_phone, v_r.base_day, v_r.base_seconds);
  else
    v_seconds := public._seconds_since(p_phone, null, 0);
  end if;

  v_met := coalesce(v_r.round = v_n and v_r.until_day >= v_today, false);
  if not v_met and v_seconds >= v_need then
    v_met := true;
    insert into public.hours_rounds as h (phone, round, met_day, until_day)
    values (p_phone, v_n, v_today,
            greatest(greatest(v_today, coalesce(v_next, v_today)) + 30, coalesce(v_k.until_day, v_today)))
    on conflict (phone) do update
      set round = excluded.round, met_day = excluded.met_day, until_day = excluded.until_day,
          told_week = false, told_last = false
    returning * into v_r;
  end if;
  return jsonb_build_object(
    'n', v_n + 1,
    'seconds', v_seconds,
    'met', v_met,
    'until', case when v_met then v_r.until_day end,
    'days_left', case when v_met then v_r.until_day - v_today end,
    -- The 30 days passed without a conversion.
    'expired', coalesce(not v_met and v_r.round = v_n and v_r.until_day < v_today, false),
    -- Older hours are in it, until that day.
    'kept_until', v_k.until_day);
end;
$$;

-- A conversion ends the round: the next one starts from zero at this moment.
create or replace function public._hours_new_round()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_today date := public._cairo_today();
begin
  insert into public.hours_rounds as h (phone, round, base_day, base_seconds)
  values (new.phone, (public._member_monetize_rules(new.phone) ->> 'conversions')::int, v_today,
          coalesce((select a.app_seconds + a.ad_seconds from public.activity_days a
                     where a.phone = new.phone and a.day = v_today), 0))
  on conflict (phone) do update
    set round = excluded.round, base_day = excluded.base_day, base_seconds = excluded.base_seconds,
        met_day = null, until_day = null, told_week = false, told_last = false;
  return null;
end;
$$;
drop trigger if exists wallet_tx_new_round on public.wallet_tx;
create trigger wallet_tx_new_round after insert on public.wallet_tx
  for each row when (new.kind = 'convert') execute function public._hours_new_round();

-- _erase_wallet() of 20270109000000 with the two tables.
create or replace function public._erase_wallet()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from public.wallet_profiles where phone = old.phone;
  delete from public.wallet_tx where phone = old.phone;
  delete from public.payout_requests where phone = old.phone and status <> 'paid';
  delete from public.hours_rounds where phone = old.phone;
  delete from public.hours_kept where phone = old.phone;
  return old;
end;
$$;

-- my_wallet() of 20270208000000 with the round's hours in place of the level's.
create or replace function public.my_wallet(p_phone text)
returns jsonb
language plpgsql
volatile security definer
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
  v_round jsonb;
begin
  perform public._require_me(p_phone);
  r := public._member_monetize_rules(p_phone);
  v_wait := make_interval(days => (r ->> 'wait_days')::int);
  v_next := (r ->> 'next_convert_at')::timestamptz;
  v_level := public._member_level(p_phone);
  v_points := public._convertible_points(p_phone);
  -- The hours of this round, not the level's: see _hours_round().
  v_round := public._hours_round(p_phone, r);
  v_hours := round((v_round ->> 'seconds')::bigint / 3600.0, 1);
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
    -- Older apps compare these with min_hours: done stays done for them too.
    'hours', case when (v_round ->> 'met')::boolean then greatest(v_hours, (r ->> 'min_hours')::numeric)
                  else v_hours end,
    'seconds', case when (v_round ->> 'met')::boolean
                    then greatest((v_round ->> 'seconds')::bigint, (r ->> 'min_hours')::bigint * 3600)
                    else (v_round ->> 'seconds')::bigint end,
    'round', v_round,
    'followers', v_followers,
    'level', v_level -> 'level',
    'next_convert_at', case when v_next > now() then v_next end,
    'eligible', v_points >= (r ->> 'min_points')::bigint and (v_round ->> 'met')::boolean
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

-- Every hour: writes down who reached the hours without opening «أرباحي».
create or replace function public.mark_hours_rounds()
returns integer language plpgsql volatile security definer set search_path = public as $$
declare
  v_today date := public._cairo_today();
  v_phone text;
  n integer := 0;
begin
  if not (public._monetize_rules() ->> 'enabled')::boolean then
    return 0;
  end if;
  for v_phone in
    select a.phone from public.activity_days a
      join public.members m on m.phone = a.phone
      left join public.hours_rounds h on h.phone = a.phone
     where a.day >= v_today - 1 and a.last_ping_at > now() - interval '70 minutes'
       and coalesce(h.until_day, v_today - 1) < v_today
     group by a.phone
  loop
    perform public._hours_round(v_phone, public._member_monetize_rules(v_phone));
    n := n + 1;
  end loop;
  return n;
end;
$$;

-- Once a day: «باقي 7 أيام» and «بكرة آخر يوم», each once a round.
create or replace function public.send_convert_reminders()
returns integer language plpgsql volatile security definer set search_path = public as $$
declare
  v_today date := public._cairo_today();
  v_row record;
  r jsonb;
  v_points bigint;
  v_followers bigint;
  v_points_short bigint;
  v_followers_short bigint;
  v_missing text;
  n integer := 0;
begin
  if not (public._monetize_rules() ->> 'enabled')::boolean then
    return 0;
  end if;
  for v_row in
    select h.phone, h.round, h.until_day - v_today as days
      from public.hours_rounds h join public.members m on m.phone = h.phone
     where (h.until_day = v_today + 7 and not h.told_week)
        or (h.until_day = v_today + 1 and not h.told_last)
  loop
    r := public._member_monetize_rules(v_row.phone);
    continue when (r ->> 'conversions')::int <> v_row.round;
    update public.hours_rounds
       set told_week = true, told_last = told_last or v_row.days = 1 where phone = v_row.phone;
    v_points := public._convertible_points(v_row.phone);
    select count(*) into v_followers from public.member_follows f where f.followee = v_row.phone;
    -- Far from the other conditions: no message about a conversion they cannot make.
    continue when v_points < 0.8 * (r ->> 'min_points')::bigint
               or v_followers < 0.8 * (r ->> 'min_followers')::bigint;
    v_points_short := greatest(0, (r ->> 'min_points')::bigint - v_points);
    v_followers_short := greatest(0, (r ->> 'min_followers')::bigint - v_followers);
    v_missing := concat_ws(' و', case when v_points_short > 0 then v_points_short || ' نقطة' end,
                                 case when v_followers_short > 0 then v_followers_short || ' متابع' end);
    perform public._notify(v_row.phone, 'system',
      case when v_row.days = 1 then '⏳ بكرة آخر يوم تحوّل نقاطك' else '⏳ باقي 7 أيام على تحويل نقاطك' end,
      case when v_missing <> '' then 'كمّلت الساعات، وناقصك ' || v_missing || ' عشان تحوّل.'
           else 'كمّلت الشروط. حوّل نقاطك لفلوس قبل ما الساعات ترجع تتحسب من جديد.' end,
      jsonb_build_object('wallet', true, 'route', '/wallet'), true);
    n := n + 1;
  end loop;
  return n;
end;
$$;

revoke all on function public._seconds_since(text, date, integer), public._hours_round(text, jsonb),
  public._hours_new_round(), public._erase_wallet(), public.mark_hours_rounds(),
  public.send_convert_reminders() from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- The members of today, once (run again, it changes nothing).
-- ---------------------------------------------------------------------
do $$
declare
  v_today date := public._cairo_today();
begin
  if exists (select 1 from public.settings where key = 'hours_rounds_from') then
    return;
  end if;
  insert into public.settings (key, value) values ('hours_rounds_from', to_jsonb(v_today::text));
  insert into public.hours_kept (phone, seconds, day, day_seconds, until_day)
  select a.phone, sum(a.app_seconds + a.ad_seconds), v_today,
         coalesce(sum(a.app_seconds + a.ad_seconds) filter (where a.day = v_today), 0), v_today + 60
    from public.activity_days a join public.members m on m.phone = a.phone
   where a.day > v_today - 30
   group by a.phone having sum(a.app_seconds + a.ad_seconds) > 0;
  -- Who converted before: their round began with the day of their last conversion, all of it.
  insert into public.hours_rounds (phone, round, base_day)
  select t.phone, count(*), (max(t.created_at) at time zone 'Africa/Cairo')::date
    from public.wallet_tx t where t.kind = 'convert' group by t.phone
  on conflict (phone) do nothing;
end $$;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('fw-hours-rounds', '26 * * * *', 'select public.mark_hours_rounds()');
    -- 12:10 or 13:10 in Cairo.
    perform cron.schedule('fw-convert-reminders', '10 10 * * *', 'select public.send_convert_reminders()');
  end if;
end $$;
notify pgrst, 'reload schema';

-- =====================================================================
-- Countdown length per reward (owner's request, 2026-12): the admin sets how long the
-- countdown runs once a draw is full, from 1 minute to 23:59. Default stays 59 minutes.
-- Idempotent.
--
-- No RPC called by clients changes (HANDOFF §0 rule 6): draw_join() and the reward-edit
-- trigger still move a round to 'counting' as before; a BEFORE UPDATE trigger on
-- draw_rounds then sets draw_at from the round's own countdown. Admin "draw now"
-- (draw_at = now()) is left alone.
-- =====================================================================

alter table public.rewards     add column if not exists countdown_minutes integer not null default 59;
alter table public.draw_rounds add column if not exists countdown_minutes integer not null default 59;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'rewards_countdown_range') then
    alter table public.rewards
      add constraint rewards_countdown_range check (countdown_minutes between 1 and 1439);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'draw_rounds_countdown_range') then
    alter table public.draw_rounds
      add constraint draw_rounds_countdown_range check (countdown_minutes between 1 and 1439);
  end if;
end $$;

-- "1 ساعة و 30 دقيقة", "59 دقيقة", "2 ساعة" for messages.
create or replace function public._countdown_text(p_minutes integer)
returns text
language sql
immutable
set search_path = public
as $$
  select case
    when p_minutes < 60 then p_minutes || ' دقيقة'
    when p_minutes % 60 = 0 then (p_minutes / 60) || ' ساعة'
    else (p_minutes / 60) || ' ساعة و ' || (p_minutes % 60) || ' دقيقة'
  end;
$$;

-- A new round takes its reward's countdown.
create or replace function public._draw_rounds_countdown_from_reward()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  select w.countdown_minutes into new.countdown_minutes from public.rewards w where w.id = new.reward_id;
  new.countdown_minutes := coalesce(new.countdown_minutes, 59);
  return new;
end;
$$;

drop trigger if exists draw_rounds_countdown_from_reward on public.draw_rounds;
create trigger draw_rounds_countdown_from_reward
  before insert on public.draw_rounds
  for each row execute function public._draw_rounds_countdown_from_reward();

-- open -> counting with a future draw time: run for the round's own countdown.
create or replace function public._draw_rounds_apply_countdown()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if old.status = 'open' and new.status = 'counting' and new.draw_at > now() then
    new.draw_at := now() + make_interval(mins => new.countdown_minutes);
  end if;
  return new;
end;
$$;

drop trigger if exists draw_rounds_apply_countdown on public.draw_rounds;
create trigger draw_rounds_apply_countdown
  before update of status on public.draw_rounds
  for each row execute function public._draw_rounds_apply_countdown();

-- Editing a reward updates its open round's countdown (runs before rewards_sync_round,
-- which may start the countdown right away).
create or replace function public._rewards_sync_countdown()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.countdown_minutes is distinct from old.countdown_minutes then
    update public.draw_rounds
       set countdown_minutes = new.countdown_minutes
     where reward_id = new.id and status = 'open';
  end if;
  return new;
end;
$$;

drop trigger if exists rewards_sync_countdown on public.rewards;
create trigger rewards_sync_countdown
  after update on public.rewards
  for each row execute function public._rewards_sync_countdown();

-- The admin notice from draw_join() said "59 دقيقة"; keep it true for any countdown.
create or replace function public._admin_notice_countdown()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_minutes integer;
begin
  if new.title like 'اكتمل العدد: %' and new.body like 'السحب هيبدأ بعد 59 دقيقة%' then
    select r.countdown_minutes into v_minutes
      from public.draw_rounds r
     where r.status = 'counting' and r.reward_title = substr(new.title, length('اكتمل العدد: ') + 1)
     order by r.created_at desc
     limit 1;
    if v_minutes is not null then
      new.body := replace(new.body, '59 دقيقة', public._countdown_text(v_minutes));
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists admin_notifications_countdown on public.admin_notifications;
create trigger admin_notifications_countdown
  before insert on public.admin_notifications
  for each row execute function public._admin_notice_countdown();

-- Rounds now say how long their countdown is (an added key; nothing removed).
create or replace function public._draw_item(p_round public.draw_rounds, p_me text)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'reward_id', w.id, 'title', w.title, 'desc', w.description, 'points', w.points,
    'sponsor', coalesce(nullif(p_round.sponsor_name, ''), w.sponsor_name),
    'winners_count', p_round.winners_count, 'min', p_round.min_participants,
    'deduct', p_round.deduct_points,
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
                 limit 24) s), '[]'::jsonb),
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
$$;

-- Members' "countdown started" notice names the real length.
create or replace function public._notify_draw_status()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_entry record;
  v_data  jsonb := public._draw_route(new);
begin
  if new.status is not distinct from old.status then
    return new;
  end if;

  -- A real countdown (admin "draw now" passes through counting with draw_at = now(), not later).
  if new.status = 'counting' and old.status = 'open' and new.draw_at > now() then
    for v_entry in select e.phone from public.draw_entries e where e.round_id = new.id loop
      perform public._notify(v_entry.phone, 'draw_countdown',
        '⏳ بدأ العد التنازلي',
        'العدد اكتمل في سحب «' || new.reward_title || '». السحب بعد '
          || public._countdown_text(new.countdown_minutes) || '، تابع العجلة!',
        v_data, true);
    end loop;

  elsif new.status = 'drawn' then
    for v_entry in
      select e.phone, exists (select 1 from public.draw_winners w
                               where w.round_id = new.id and w.phone = e.phone) as won
        from public.draw_entries e
       where e.round_id = new.id
    loop
      if v_entry.won then
        perform public._notify(v_entry.phone, 'draw_win',
          '🎉 مبروك! كسبت',
          'كسبت «' || new.reward_title || '». افتح الجوايز ← السحب وحمّل جايزتك.',
          v_data, true);
      else
        perform public._notify(v_entry.phone, 'draw_result',
          'اتسحبت «' || new.reward_title || '»',
          'المرة دي مكسبتش. شوف الفايزين، وجولة جديدة بتبدأ قريب.',
          v_data);
      end if;
    end loop;

  elsif new.status = 'cancelled' and old.status in ('open', 'counting') then
    for v_entry in
      select e.phone, e.points_paid from public.draw_entries e where e.round_id = new.id and e.points_paid > 0
    loop
      perform public._notify(v_entry.phone, 'draw_refund',
        'رجعتلك ' || v_entry.points_paid || ' نقطة',
        'الإدارة بدأت جولة جديدة في سحب «' || new.reward_title || '» ونقاطك رجعت.',
        v_data);
    end loop;
  end if;
  return new;
end;
$$;

revoke execute on function
  public._countdown_text(integer),
  public._draw_rounds_countdown_from_reward(),
  public._draw_rounds_apply_countdown(),
  public._rewards_sync_countdown(),
  public._admin_notice_countdown(),
  public._draw_item(public.draw_rounds, text),
  public._notify_draw_status()
from public, anon, authenticated;

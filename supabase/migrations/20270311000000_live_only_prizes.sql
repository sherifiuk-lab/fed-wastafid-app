-- «للبث بس»: whoever creates a prize (the admin or an advertiser) chooses where members may join its
-- draw: «عام», from the prizes page and from a broadcast, or only from inside a live broadcast that
-- shows it. draw_join() decides, so every version of the app is held to it. Re-runnable.

alter table public.rewards add column if not exists live_only boolean not null default false;
alter table public.reward_requests add column if not exists live_only boolean not null default false;

-- Is this member watching, right now, a broadcast with this prize? The room asks for its state every
-- few seconds; a minute forgives a weak connection.
create or replace function public._watching_prize(p_phone text, p_reward uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.live_streams s
                   join public.live_viewers v on v.stream_id = s.id
                  where s.reward_id = p_reward and s.status = 'live'
                    and v.phone = p_phone and not v.kicked
                    and v.last_at > now() - interval '60 seconds');
$$;

-- draw_join() of the baseline with the check.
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

-- _draw_item() of 20261217000000 with where to join, and the broadcast showing it now (for its
-- «ادخل البث» button).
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

-- _approve_reward_request() of 20270223000000 with the choice.
CREATE OR REPLACE FUNCTION public._approve_reward_request(p_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_req    public.reward_requests;
  v_reward uuid;
  v_name   text;
begin
  select * into v_req from public.reward_requests r where r.id = p_id for update;
  if not found or v_req.status = 'approved' then
    return v_req.reward_id;
  end if;
  -- An edit of a live prize: change it in place (its draw goes on).
  if v_req.reward_id is not null then
    perform public._check_reward_edit(v_req.reward_id, v_req.title, v_req.description, v_req.points,
                                      v_req.min_participants, v_req.winners_count);
    insert into public.reward_secrets (reward_id, prize_codes, prize_link)
    values (v_req.reward_id, v_req.prize_codes, v_req.prize_link)
    on conflict (reward_id) do update
      set prize_codes = excluded.prize_codes, prize_link = excluded.prize_link;
    update public.rewards
       set title = v_req.title, description = v_req.description, points = v_req.points,
           min_participants = v_req.min_participants, winners_count = v_req.winners_count,
           countdown_minutes = v_req.countdown_minutes, contact_email = v_req.contact_email,
           ad_id = v_req.ad_id, live_only = v_req.live_only
     where id = v_req.reward_id;
    update public.reward_requests
       set status = 'approved', reviewed_at = now(), review_note = ''
     where id = p_id;
    return v_req.reward_id;
  end if;
  select m.name into v_name from public.members m where m.phone = v_req.owner_phone;
  insert into public.rewards (title, description, points, sort_order, min_participants, winners_count,
                              sponsor_name, deduct_points, countdown_minutes, owner_phone, contact_email,
                              live_only)
  values (v_req.title, v_req.description, v_req.points,
          coalesce((select max(w.sort_order) + 1 from public.rewards w), 0),
          v_req.min_participants, v_req.winners_count,
          coalesce(nullif(v_req.sponsor_name, ''), v_name, ''), true,
          v_req.countdown_minutes, v_req.owner_phone, v_req.contact_email, v_req.live_only)
  returning id into v_reward;
  insert into public.reward_secrets (reward_id, prize_codes, prize_link)
  values (v_reward, v_req.prize_codes, v_req.prize_link);
  update public.reward_requests
     set status = 'approved', reward_id = v_reward, reviewed_at = now(), review_note = ''
   where id = p_id;
  return v_reward;
end;
$function$;

-- NEW. member_submit_reward_v2 with the choice. Without waiting for approval the prize is already out
-- when v2 returns, so it is told too.
create or replace function public.member_submit_reward_v3(
  p_phone text, p_title text, p_description text, p_points integer, p_min integer,
  p_winners integer, p_countdown integer, p_deduct boolean, p_codes text, p_link text,
  p_email text, p_ad_id uuid, p_live_only boolean)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_result jsonb;
  v_reward uuid;
begin
  v_result := public.member_submit_reward_v2(p_phone, p_title, p_description, p_points, p_min, p_winners,
                                             p_countdown, p_deduct, p_codes, p_link, p_email, p_ad_id);
  update public.reward_requests set live_only = coalesce(p_live_only, false)
   where id = (v_result ->> 'id')::uuid returning reward_id into v_reward;
  update public.rewards set live_only = coalesce(p_live_only, false) where id = v_reward;
  return v_result;
end;
$$;

-- NEW. member_edit_reward with the choice: set first, for the approval inside it to carry.
create or replace function public.member_edit_reward_v2(
  p_phone text, p_id uuid, p_title text, p_description text, p_points integer, p_min integer,
  p_winners integer, p_countdown integer, p_codes text, p_link text, p_email text, p_ad_id uuid,
  p_live_only boolean)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  perform public._require_me(p_phone);
  update public.reward_requests set live_only = coalesce(p_live_only, false)
   where id = p_id and owner_phone = p_phone;
  return public.member_edit_reward(p_phone, p_id, p_title, p_description, p_points, p_min, p_winners,
                                   p_countdown, p_codes, p_link, p_email, p_ad_id);
end;
$$;

-- my_reward_requests_v2() of 20270223000000 with the choice.
CREATE OR REPLACE FUNCTION public.my_reward_requests_v2(p_phone text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  perform public._require_me(p_phone);
  return coalesce((
    select jsonb_agg(
             jsonb_build_object(
               'id', r.id, 'title', r.title, 'description', r.description, 'points', r.points,
               'min', r.min_participants, 'winners', r.winners_count, 'countdown', r.countdown_minutes,
               'codes', r.prize_codes, 'link', r.prize_link, 'email', r.contact_email, 'ad_id', r.ad_id,
               'status', r.status, 'review_note', r.review_note, 'created_at', r.created_at,
               'reward_id', r.reward_id, 'live_only', r.live_only,
               'locked', r.reward_id is not null and public._reward_has_entrants(r.reward_id))
             || case when r.status = 'approved' and w.id is not null then jsonb_build_object(
               'title', w.title, 'description', coalesce(w.description, ''), 'points', w.points,
               'min', w.min_participants, 'winners', w.winners_count, 'countdown', w.countdown_minutes,
               'codes', coalesce(s.prize_codes, ''), 'link', coalesce(s.prize_link, ''),
               'email', coalesce(w.contact_email, ''), 'ad_id', w.ad_id, 'live_only', w.live_only) else '{}'::jsonb end
             order by r.created_at desc)
      from public.reward_requests r
      left join public.rewards w on w.id = r.reward_id
      left join public.reward_secrets s on s.reward_id = w.id
     where r.owner_phone = p_phone), '[]'::jsonb);
end;
$function$;

-- live_my_rewards() of 20270302000000: the host sees which prizes wait for a broadcast.
CREATE OR REPLACE FUNCTION public.live_my_rewards(p_phone text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  perform public._live_me(p_phone);
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', w.id, 'title', w.title, 'points', w.points, 'live_only', w.live_only,
             'status', coalesce(r.status, 'open'), 'min', w.min_participants, 'draw_at', r.draw_at,
             'joined', (select count(*) from public.draw_entries e where e.round_id = r.id))
             order by r.status is distinct from 'counting', w.sort_order, w.created_at)
      from public.rewards w
      left join lateral (select * from public.draw_rounds x where x.reward_id = w.id and x.status <> 'cancelled'
                          order by x.created_at desc limit 1) r on true
     where public._live_own_reward(p_phone, w.id)), '[]'::jsonb);
end;
$function$;

revoke execute on function
  public._watching_prize(text, uuid),
  public.member_submit_reward_v3(text, text, text, integer, integer, integer, integer, boolean, text, text, text, uuid, boolean),
  public.member_edit_reward_v2(text, uuid, text, text, integer, integer, integer, integer, text, text, text, uuid, boolean)
  from public, anon, authenticated;
grant execute on function
  public.member_submit_reward_v3(text, text, text, integer, integer, integer, integer, boolean, text, text, text, uuid, boolean),
  public.member_edit_reward_v2(text, uuid, text, text, integer, integer, integer, integer, text, text, text, uuid, boolean)
  to anon, authenticated;
notify pgrst, 'reload schema';

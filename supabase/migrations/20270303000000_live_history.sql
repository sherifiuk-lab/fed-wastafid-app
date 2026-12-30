-- What a broadcast leaves behind, and more to do inside it.
--   * live_history(), live_summary(): the host's past broadcasts: who watched, tapped, wrote,
--     talked, won and bought; my_live_activity(): the same from a viewer's side;
--   * a coupon bought (or won) during a broadcast remembers it, and so does a draw;
--   * live_gift(): the host's coupon, free, to those who tapped most;
--   * live_coupon_timer(): the coupon leaves the broadcast at a time everyone sees;
--   * live_poll(), live_poll_vote(), live_poll_close(): one question at a time;
--   * live_goal(): a coupon that comes out once the reactions reach a number;
--   * live_again(): once a broadcast, the same prize again for everyone who did not win it.
-- live_state() carries all of it. Re-runnable.

alter table public.live_streams add column if not exists coupon_until timestamptz;
alter table public.live_streams add column if not exists gifted_at timestamptz;
alter table public.live_streams add column if not exists again_at timestamptz;
-- goal_base: the reactions when it was set; goal_at: when it was reached.
alter table public.live_streams add column if not exists goal_n integer;
alter table public.live_streams add column if not exists goal_base integer not null default 0;
alter table public.live_streams add column if not exists goal_at timestamptz;
alter table public.live_streams add column if not exists
  goal_coupon uuid references public.coupons (id) on delete set null;
create index if not exists live_streams_goal_coupon_idx on public.live_streams (goal_coupon) where goal_coupon is not null;
create index if not exists live_viewers_phone_idx on public.live_viewers (phone, joined_at desc);

alter table public.coupon_redemptions add column if not exists
  stream_id uuid references public.live_streams (id) on delete set null;
alter table public.coupon_redemptions add column if not exists gift boolean not null default false;
create index if not exists coupon_redemptions_stream_idx on public.coupon_redemptions (stream_id) where stream_id is not null;

-- How many of the prize's codes the rounds before this one gave out.
alter table public.draw_rounds add column if not exists code_from integer not null default 0;

create table if not exists public.live_draws (
  stream_id uuid not null references public.live_streams (id) on delete cascade,
  round_id  uuid not null references public.draw_rounds (id) on delete cascade,
  primary key (stream_id, round_id)
);
create index if not exists live_draws_round_idx on public.live_draws (round_id);

create table if not exists public.live_polls (
  id         uuid primary key default gen_random_uuid(),
  stream_id  uuid not null references public.live_streams (id) on delete cascade,
  question   text not null check (char_length(question) between 1 and 100),
  options    text[] not null check (cardinality(options) between 2 and 4),
  created_at timestamptz not null default now(),
  closed_at  timestamptz
);
create index if not exists live_polls_stream_idx on public.live_polls (stream_id, created_at desc);

create table if not exists public.live_poll_votes (
  poll_id uuid not null references public.live_polls (id) on delete cascade,
  phone   text not null references public.members (phone) on delete cascade on update cascade,
  choice  integer not null,
  primary key (poll_id, phone)
);
create index if not exists live_poll_votes_phone_idx on public.live_poll_votes (phone);

do $$
declare
  t text;
begin
  foreach t in array array['live_draws', 'live_polls', 'live_poll_votes'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "%s: admin all" on public.%I', t, t);
    execute format('create policy "%s: admin all" on public.%I for all to authenticated '
                   'using (public.is_admin()) with check (public.is_admin())', t, t);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- What happened inside a broadcast remembers it
-- ---------------------------------------------------------------------------

create or replace function public._live_mark_sale()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.stream_id is null then
    select s.id into new.stream_id from public.live_streams s
     where s.coupon_id = new.coupon_id and s.status = 'live'
       and (s.coupon_until is null or s.coupon_until > now())
       and public._live_here(s.id, new.phone)
     order by s.started_at desc limit 1;
  end if;
  return new;
end;
$$;
drop trigger if exists coupon_redemptions_live on public.coupon_redemptions;
create trigger coupon_redemptions_live before insert on public.coupon_redemptions
  for each row execute function public._live_mark_sale();

create or replace function public._live_mark_draw()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.live_draws (stream_id, round_id)
  select s.id, new.id from public.live_streams s where s.reward_id = new.reward_id and s.status = 'live'
  on conflict do nothing;
  return null;
end;
$$;
drop trigger if exists draw_rounds_live on public.draw_rounds;
create trigger draw_rounds_live after update of status on public.draw_rounds
  for each row when (new.status = 'drawn' and old.status <> 'drawn')
  execute function public._live_mark_draw();

-- The broadcasts so far: what was pinned until their end is all that is known.
update public.coupon_redemptions r set stream_id = s.id
  from public.live_streams s join public.live_viewers v on v.stream_id = s.id
 where r.stream_id is null and s.coupon_id = r.coupon_id and v.phone = r.phone
   and r.created_at between greatest(s.started_at, v.joined_at) and coalesce(s.ended_at, now());
insert into public.live_draws (stream_id, round_id)
select s.id, r.id from public.live_streams s join public.draw_rounds r on r.reward_id = s.reward_id
 where r.status = 'drawn' and r.drawn_at between s.started_at and coalesce(s.ended_at, now())
on conflict do nothing;

-- ---------------------------------------------------------------------------
-- During the broadcast
-- ---------------------------------------------------------------------------

create or replace function public._live_taps(p_stream uuid)
returns integer language sql stable security definer set search_path = public as $$
  select coalesce(sum(r.n), 0)::integer from public.live_reactions r where r.stream_id = p_stream;
$$;

-- The host's own broadcast while it is on, locked.
create or replace function public._live_mine(p_phone text, p_stream uuid)
returns public.live_streams language plpgsql volatile security definer set search_path = public as $$
declare
  v_s public.live_streams;
begin
  perform public._live_me(p_phone);
  select * into v_s from public.live_streams where id = p_stream and host = p_phone and status = 'live' for update;
  if v_s.id is null then
    raise exception 'البث ده خلص';
  end if;
  return v_s;
end;
$$;

create or replace function public._live_own_coupon(p_phone text, p_coupon uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.coupons c
                  where c.id = p_coupon and c.owner_phone = p_phone and c.status = 'published' and c.remaining > 0
                    and (c.expires_at is null or c.expires_at > now()));
$$;

-- Another coupon, or the same one pinned again after its time, starts without a time.
create or replace function public._live_coupon_reset()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.coupon_id is distinct from old.coupon_id or new.coupon_until <= now() then
    new.coupon_until := null;
  end if;
  return new;
end;
$$;
drop trigger if exists live_streams_coupon_reset on public.live_streams;
create trigger live_streams_coupon_reset before update of coupon_id on public.live_streams
  for each row execute function public._live_coupon_reset();

-- null: no time.
create or replace function public.live_coupon_timer(p_phone text, p_stream uuid, p_minutes integer)
returns void language plpgsql volatile security definer set search_path = public as $$
declare
  v_s public.live_streams := public._live_mine(p_phone, p_stream);
begin
  if v_s.coupon_id is null then
    raise exception 'ثبّت كوبون الأول';
  end if;
  if p_minutes is not null and p_minutes not between 1 and 60 then
    raise exception 'الوقت من دقيقة لساعة';
  end if;
  update public.live_streams set coupon_until = now() + make_interval(mins => p_minutes) where id = p_stream;
end;
$$;

-- null takes it off.
create or replace function public.live_goal(p_phone text, p_stream uuid, p_n integer, p_coupon uuid)
returns void language plpgsql volatile security definer set search_path = public as $$
begin
  perform public._live_mine(p_phone, p_stream);
  if p_n is not null then
    if p_n not between 10 and 1000000 then
      raise exception 'الهدف من 10 لمليون تفاعل';
    end if;
    if not public._live_own_coupon(p_phone, p_coupon) then
      raise exception 'الكوبون ده مش متاح';
    end if;
  end if;
  update public.live_streams
     set goal_n = p_n, goal_coupon = case when p_n is null then null else p_coupon end,
         goal_base = public._live_taps(p_stream), goal_at = null
   where id = p_stream;
end;
$$;

-- The first phone to ask after the number is reached brings the coupon out, for everyone.
create or replace function public._live_goal_check(p_s public.live_streams)
returns public.live_streams language plpgsql volatile security definer set search_path = public as $$
declare
  v_s public.live_streams;
begin
  if p_s.status <> 'live' or p_s.goal_n is null or p_s.goal_at is not null
     or public._live_taps(p_s.id) - p_s.goal_base < p_s.goal_n then
    return p_s;
  end if;
  update public.live_streams s
     set goal_at = now(),
         coupon_id = case when public._live_own_coupon(s.host, s.goal_coupon) then s.goal_coupon else s.coupon_id end
   where s.id = p_s.id and s.goal_at is null and s.goal_n is not null
  returning * into v_s;
  if v_s.id is null then
    select * into v_s from public.live_streams where id = p_s.id;
  end if;
  return v_s;
end;
$$;

create or replace function public.live_poll(p_phone text, p_stream uuid, p_question text, p_options text[])
returns uuid language plpgsql volatile security definer set search_path = public as $$
declare
  v_id uuid;
  v_q  text := regexp_replace(trim(coalesce(p_question, '')), '\s+', ' ', 'g');
  v_o  text[];
begin
  perform public._live_mine(p_phone, p_stream);
  select coalesce(array_agg(left(x.o, 40) order by x.ord), '{}') into v_o
    from (select regexp_replace(trim(u.o), '\s+', ' ', 'g') as o, u.ord
            from unnest(p_options) with ordinality as u (o, ord)) x where x.o <> '';
  if v_q = '' or cardinality(v_o) not between 2 and 4 then
    raise exception 'اكتب السؤال واختيارين على الأقل';
  end if;
  update public.live_polls set closed_at = now() where stream_id = p_stream and closed_at is null;
  -- clock_timestamp(): the newest one is always the last.
  insert into public.live_polls (stream_id, question, options, created_at)
  values (p_stream, left(v_q, 100), v_o, clock_timestamp()) returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.live_poll_close(p_phone text, p_stream uuid)
returns void language plpgsql volatile security definer set search_path = public as $$
begin
  perform public._live_mine(p_phone, p_stream);
  update public.live_polls set closed_at = now() where stream_id = p_stream and closed_at is null;
end;
$$;

-- One vote each, not changed after.
create or replace function public.live_poll_vote(p_phone text, p_poll uuid, p_choice integer)
returns void language plpgsql volatile security definer set search_path = public as $$
declare
  v_p public.live_polls;
begin
  perform public._live_me(p_phone);
  select p.* into v_p from public.live_polls p join public.live_streams s on s.id = p.stream_id
   where p.id = p_poll and p.closed_at is null and s.status = 'live' and public._live_here(s.id, p_phone);
  if v_p.id is null then
    raise exception 'التصويت ده خلص';
  end if;
  if p_choice is null or p_choice not between 1 and cardinality(v_p.options) then
    raise exception 'الاختيار ده مش موجود';
  end if;
  insert into public.live_poll_votes (poll_id, phone, choice) values (p_poll, p_phone, p_choice)
  on conflict do nothing;
end;
$$;

-- What the prize's next round inside this broadcast starts from: its last one, drawn here.
create or replace function public._live_again_from(p_s public.live_streams)
returns uuid language sql stable security definer set search_path = public as $$
  select r.id from (select * from public.draw_rounds x
                     where x.reward_id = p_s.reward_id and x.status <> 'cancelled'
                     order by x.created_at desc limit 1) r
   where p_s.status = 'live' and p_s.again_at is null and r.status = 'drawn'
     and r.drawn_at >= p_s.started_at
     and exists (select 1 from public.draw_entries e where e.round_id = r.id
                    and not exists (select 1 from public.draw_winners w
                                     where w.round_id = r.id and w.phone = e.phone));
$$;

-- Everyone who was in the draw and did not win, free; a minute for others to join as usual.
create or replace function public.live_again(p_phone text, p_stream uuid)
returns void language plpgsql volatile security definer set search_path = public as $$
declare
  v_s    public.live_streams := public._live_mine(p_phone, p_stream);
  v_old  public.draw_rounds;
  v_id   uuid;
begin
  if v_s.reward_id is null or not public._live_own_reward(p_phone, v_s.reward_id) then
    raise exception 'الجايزة دي مش متاحة';
  end if;
  if v_s.again_at is not null then
    raise exception 'الجولة التانية مرة واحدة في البث';
  end if;
  perform pg_advisory_xact_lock(hashtext('fw-draw-' || v_s.reward_id::text));
  select * into v_old from public.draw_rounds where id = public._live_again_from(v_s);
  if v_old.id is null then
    raise exception 'مفيش حد يدخل جولة تانية';
  end if;
  insert into public.draw_rounds (reward_id, reward_title, points, deduct_points, min_participants,
                                  winners_count, sponsor_name, status, draw_at, code_from)
  values (v_old.reward_id, v_old.reward_title, v_old.points, v_old.deduct_points, v_old.min_participants,
          v_old.winners_count, v_old.sponsor_name, 'counting', now() + interval '1 minute',
          v_old.code_from + v_old.winners_count)
  returning id into v_id;
  insert into public.draw_entries (round_id, phone, name, points_paid)
  select v_id, e.phone, e.name, 0 from public.draw_entries e
   where e.round_id = v_old.id
     and not exists (select 1 from public.draw_winners w where w.round_id = v_old.id and w.phone = e.phone);
  update public.live_streams set again_at = now(), draw_on = true where id = p_stream;
end;
$$;

-- Who won the first round leaves the second to the others.
create or replace function public._live_again_entry()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from public.draw_rounds r
               join public.draw_rounds o on o.reward_id = r.reward_id and o.created_at < r.created_at
                                          and o.code_from + o.winners_count = r.code_from
               join public.draw_winners w on w.round_id = o.id and w.phone = new.phone
              where r.id = new.round_id and r.code_from > 0) then
    raise exception 'إنت كسبت الجولة الأولى، الجولة دي لباقي الناس';
  end if;
  return new;
end;
$$;
drop trigger if exists draw_entries_again on public.draw_entries;
create trigger draw_entries_again before insert on public.draw_entries
  for each row execute function public._live_again_entry();

-- _run_draw() of the baseline: a second round gives the prize's next codes, not the same ones.
-- One code alone is shared by several winners, but one winner's code is never given again: the
-- second one has none, and gets the prize from its owner as for a prize without codes.
create or replace function public._run_draw(p_round_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_round public.draw_rounds;
  v_codes text[] := '{}';
  v_link  text   := '';
  v_names text;
begin
  select * into v_round from public.draw_rounds r where r.id = p_round_id for update;
  if not found or v_round.status <> 'counting' or v_round.draw_at > now() then
    return;
  end if;

  select coalesce(array_remove(array(
           select trim(line)
             from unnest(string_to_array(replace(s.prize_codes, E'\r', ''), E'\n')) as line), ''), '{}'),
         coalesce(s.prize_link, '')
    into v_codes, v_link
    from public.reward_secrets s
   where s.reward_id = v_round.reward_id;
  v_codes := coalesce(v_codes, '{}');
  v_link  := coalesce(v_link, '');

  insert into public.draw_winners (round_id, rank, phone, name, prize_code, prize_link)
  select v_round.id, w.rk, w.phone, w.name,
         coalesce(case when array_length(v_codes, 1) = 1 and (v_round.code_from = 0 or v_round.winners_count > 1)
                         then v_codes[1] else v_codes[v_round.code_from + w.rk] end, ''),
         v_link
    from (select e.phone, e.name, row_number() over (order by gen_random_uuid()) as rk
            from public.draw_entries e
           where e.round_id = v_round.id) w
   where w.rk <= v_round.winners_count;

  update public.draw_rounds set status = 'drawn', drawn_at = v_round.draw_at where id = v_round.id;

  select string_agg(w.name || ' (' || w.phone || ')', '، ' order by w.rank)
    into v_names
    from public.draw_winners w
   where w.round_id = v_round.id;
  insert into public.admin_notifications (title, body)
  values ('تم السحب على: ' || v_round.reward_title, 'الفايز: ' || coalesce(v_names, 'مفيش مشتركين'));
end;
$$;

-- To the first p_n who tapped most and may use it: free, in «كوبوناتي» like any other. Once a
-- broadcast, while it is on or in the day after. Gives how many got it.
create or replace function public.live_gift(p_phone text, p_stream uuid, p_coupon uuid, p_n integer)
returns integer language plpgsql volatile security definer set search_path = public as $$
declare
  v_s   public.live_streams;
  v_c   public.coupons;
  v_who record;
  v_n   integer := 0;
begin
  perform public._live_me(p_phone);
  select * into v_s from public.live_streams
   where id = p_stream and host = p_phone and started_at is not null
     and (status = 'live' or ended_at > now() - interval '1 day') for update;
  if v_s.id is null then
    raise exception 'الهدية لحد يوم بعد البث';
  end if;
  if v_s.gifted_at is not null then
    raise exception 'الهدية اتبعتت خلاص';
  end if;
  if p_n is null or p_n not between 1 and 3 then
    raise exception 'الهدية لأول 3 بالكتير';
  end if;
  select * into v_c from public.coupons where id = p_coupon for update;
  if not public._live_own_coupon(p_phone, p_coupon) then
    raise exception 'الكوبون ده مش متاح';
  end if;
  if v_c.remaining < p_n then
    raise exception 'فاضل % بس من الكوبون ده', v_c.remaining;
  end if;
  for v_who in
    select v.phone from public.live_viewers v join public.members m on m.phone = v.phone
     where v.stream_id = p_stream and v.taps > 0 and not v.kicked
       and (v_c.governorate = '' or v_c.governorate = coalesce(m.governorate, ''))
       and not exists (select 1 from public.member_blocks b
                        where (b.blocker = v.phone and b.blocked = p_phone)
                           or (b.blocker = p_phone and b.blocked = v.phone))
       and not exists (select 1 from public.coupon_redemptions r
                        where r.coupon_id = v_c.id and r.round = v_c.round and r.phone = v.phone)
     order by v.taps desc, v.joined_at limit p_n
  loop
    insert into public.coupon_redemptions (coupon_id, phone, code, points, round, stream_id, gift)
    values (v_c.id, v_who.phone, public._prize_code(), 0, v_c.round, p_stream, true);
    perform public._notify(v_who.phone, 'system', '🎁 هدية من ' || public._short_name(p_phone),
      'كنت من الأعلى تفاعلًا في البث وكسبت «' || v_c.title || '». الكود في كوبوناتي.',
      jsonb_build_object('route', '/rewards/coupons'), true);
    v_n := v_n + 1;
  end loop;
  if v_n = 0 then
    raise exception 'مفيش حد من الأعلى تفاعلًا ينفع ياخد الكوبون ده';
  end if;
  update public.coupons set remaining = remaining - v_n where id = v_c.id;
  update public.live_streams set gifted_at = now() where id = p_stream;
  return v_n;
end;
$$;

-- What live_state() adds. Seconds, not times: the phones' clocks differ.
create or replace function public._live_extra(p_s public.live_streams, p_me text)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'coupon_left', case when p_s.coupon_until > now()
                        then ceil(extract(epoch from p_s.coupon_until - now()))::integer end,
    -- Reached: it says so for a minute.
    'goal', case when p_s.goal_n is null or p_s.goal_at < now() - interval '1 minute' then null else jsonb_build_object(
              'n', p_s.goal_n, 'done', p_s.goal_at is not null,
              'now', case when p_s.goal_at is not null then p_s.goal_n
                          else least(p_s.goal_n, greatest(0, public._live_taps(p_s.id) - p_s.goal_base)) end,
              'title', coalesce((select c.title from public.coupons c where c.id = p_s.goal_coupon), '')) end,
    -- A closed one stays a minute for its result.
    'poll', (select jsonb_build_object('id', p.id, 'question', p.question, 'options', to_jsonb(p.options),
                      'open', p.closed_at is null,
                      'mine', (select v.choice from public.live_poll_votes v where v.poll_id = p.id and v.phone = p_me),
                      'votes', (select jsonb_agg((select count(*) from public.live_poll_votes v
                                                   where v.poll_id = p.id and v.choice = g.i) order by g.i)
                                  from generate_series(1, cardinality(p.options)) as g (i)))
               from (select * from public.live_polls x where x.stream_id = p_s.id
                      order by x.created_at desc limit 1) p
              where p.closed_at is null or p.closed_at > now() - interval '1 minute'),
    'again', p_s.host = p_me and public._live_again_from(p_s) is not null,
    'second', p_s.again_at is not null and exists (select 1 from public.draw_rounds r
                where r.reward_id = p_s.reward_id and r.status <> 'cancelled' and r.created_at >= p_s.again_at),
    'sold', case when p_s.host = p_me then
              (select count(*) from public.coupon_redemptions r where r.stream_id = p_s.id and not r.gift) else 0 end,
    'gifted', p_s.gifted_at is not null);
$$;

-- live_state() of 20270302000000 with _live_extra(), the goal, and faces for the comments.
create or replace function public.live_state(p_phone text, p_stream uuid, p_after bigint default 0)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare
  v_s public.live_streams;
  v_kicked boolean := false;
  v_in boolean := false;
begin
  perform public._live_me(p_phone);
  -- Before the sweep: a host who was away for a moment is back in time.
  update public.live_streams set last_seen_at = now()
   where id = p_stream and host = p_phone and status <> 'ended' and last_seen_at > now() - interval '60 seconds';
  if exists (select 1 from public.live_streams s where s.id = p_stream and s.status <> 'ended'
                and (s.last_seen_at < now() - interval '60 seconds'
                     or s.started_at < now() - make_interval(mins => public._setting_int('live_minutes', 60)))) then
    perform public._live_sweep();
  end if;
  select * into v_s from public.live_streams where id = p_stream;
  if v_s.id is null or not public._live_visible(p_phone, v_s.host) then
    return jsonb_build_object('status', 'ended');
  end if;
  if v_s.host <> p_phone and v_s.status <> 'ended' then
    update public.live_viewers v
       set seconds = v.seconds + least(20, extract(epoch from now() - v.last_at))::integer, last_at = now()
     where v.stream_id = p_stream and v.phone = p_phone
     returning v.kicked, v.phone is not null into v_kicked, v_in;
    if v_kicked is distinct from false then
      return jsonb_build_object('status', case when v_kicked then 'kicked' else 'ended' end);
    end if;
  end if;
  if v_in then
    perform public._live_pay(p_phone, p_stream);
  end if;
  v_s := public._live_goal_check(v_s);
  return jsonb_build_object(
    'status', v_s.status, 'ended_by', v_s.ended_by, 'rev', v_s.rev, 'peak', v_s.peak,
    'viewers', public._live_count(p_stream),
    'left', greatest(0, public._setting_int('live_minutes', 60) * 60
                        - extract(epoch from now() - coalesce(v_s.started_at, now()))::integer),
    'note', v_s.note,
    'reactions', coalesce((select jsonb_object_agg(r.kind, r.n) from public.live_reactions r
                            where r.stream_id = p_stream), '{}'::jsonb),
    'prize', case when v_s.reward_id is null then null else jsonb_build_object(
               'id', v_s.reward_id, 'show', v_s.draw_on, 'ready', public._live_draw_ready(v_s),
               -- Changes when somebody joins or the draw moves: the app asks live_draw() again.
               'mark', (select r.id::text || r.status || coalesce(extract(epoch from r.draw_at)::bigint, 0)
                               || '/' || (select count(*) from public.draw_entries e where e.round_id = r.id)
                          from public.draw_rounds r
                         where r.reward_id = v_s.reward_id and r.status <> 'cancelled'
                         order by r.created_at desc limit 1)) end,
    'fans', public._live_top(p_phone, p_stream, 3),
    'mine', coalesce((select jsonb_build_object('taps', v.taps, 'points', v.points) from public.live_viewers v
                       where v.stream_id = p_stream and v.phone = p_phone), '{"taps": 0, "points": 0}'::jsonb),
    'speak_max', least(2, public._setting_int('live_speakers', 2)),
    'speak', (select sp.status from public.live_speakers sp
               where sp.stream_id = p_stream and sp.phone = p_phone and sp.status <> 'off'),
    'asks', case when v_s.host = p_phone then
              (select count(*) from public.live_speakers sp
                where sp.stream_id = p_stream and sp.status = 'asked' and public._live_here(p_stream, sp.phone))
            else 0 end,
    'speakers', case when v_s.status <> 'live' then '[]'::jsonb else coalesce((
      select jsonb_agg(jsonb_build_object('id', m.id, 'name', regexp_replace(trim(m.name), '\s+', ' ', 'g'),
                         'avatar', coalesce(m.avatar, ''), 'rev', sp.rev, 'mine', sp.phone = p_phone)
                       order by m.id)
        from public.live_speakers sp join public.members m on m.phone = sp.phone
       where sp.stream_id = p_stream and sp.status = 'on' and public._live_here(p_stream, sp.phone)), '[]'::jsonb) end,
    'coupon', (select jsonb_build_object('id', c.id, 'title', c.title, 'points_cost', c.points_cost,
                        'remaining', c.remaining, 'governorate', c.governorate,
                        'mine', exists (select 1 from public.coupon_redemptions r
                                         where r.coupon_id = c.id and r.round = c.round and r.phone = p_phone))
                 from public.coupons c
                where c.id = v_s.coupon_id and c.status = 'published'
                  and (c.expires_at is null or c.expires_at > now())
                  and (v_s.coupon_until is null or v_s.coupon_until > now())),
    'comments', coalesce((
      select jsonb_agg(jsonb_build_object('id', c.id, 'body', c.body, 'mine', c.phone = p_phone,
                         'host', c.phone = v_s.host, 'member', m.id, 'name', m.name,
                         'avatar', case when m.avatar like 'http%' then m.avatar else '' end) order by c.id)
        from (select * from public.live_comments x
               where x.stream_id = p_stream and x.id > coalesce(p_after, 0) and x.hidden_at is null
               order by x.id desc limit 40) c
        join public.members m on m.phone = c.phone
       where not exists (select 1 from public.member_blocks b
                          where (b.blocker = c.phone and b.blocked = p_phone)
                             or (b.blocker = p_phone and b.blocked = c.phone))), '[]'::jsonb),
    'hidden', coalesce((
      select jsonb_agg(c.id) from public.live_comments c
       where c.stream_id = p_stream and c.hidden_at > now() - interval '1 minute'), '[]'::jsonb))
    || public._live_extra(v_s, p_phone);
end;
$$;

-- ---------------------------------------------------------------------------
-- After it
-- ---------------------------------------------------------------------------

create or replace function public._live_winners(p_stream uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('title', r.reward_title, 'names', coalesce((
             select jsonb_agg(array_to_string((regexp_split_to_array(trim(w.name), '\s+'))[1:2], ' ') order by w.rank)
               from public.draw_winners w where w.round_id = r.id), '[]'::jsonb)) order by r.drawn_at), '[]'::jsonb)
    from public.live_draws d join public.draw_rounds r on r.id = d.round_id where d.stream_id = p_stream;
$$;

create or replace function public._live_seconds(p_s public.live_streams)
returns integer language sql stable set search_path = public as $$
  select greatest(0, extract(epoch from coalesce(p_s.ended_at, now()) - p_s.started_at))::integer;
$$;

create or replace function public.live_history(p_phone text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  perform public._live_me(p_phone);
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', s.id, 'title', s.title, 'started_at', s.started_at, 'seconds', public._live_seconds(s),
             'peak', s.peak, 'taps', public._live_taps(s.id),
             'viewers', (select count(*) from public.live_viewers v where v.stream_id = s.id),
             'sold', (select count(*) from public.coupon_redemptions r where r.stream_id = s.id and not r.gift),
             'winners', public._live_winners(s.id)) order by s.started_at desc)
      from (select * from public.live_streams x
             where x.host = p_phone and x.status = 'ended' and x.started_at is not null
             order by x.started_at desc limit 100) s), '[]'::jsonb);
end;
$$;

-- One of mine, whole; the admin, anyone's.
create or replace function public.live_summary(p_phone text, p_stream uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_s public.live_streams;
begin
  perform public._live_me(p_phone);
  select * into v_s from public.live_streams
   where id = p_stream and started_at is not null and (host = p_phone or public.is_admin());
  if v_s.id is null then
    raise exception 'البث ده مش موجود';
  end if;
  return jsonb_build_object(
    'id', v_s.id, 'title', v_s.title, 'started_at', v_s.started_at, 'seconds', public._live_seconds(v_s),
    'peak', v_s.peak, 'taps', public._live_taps(v_s.id),
    'viewers', (select count(*) from public.live_viewers v where v.stream_id = v_s.id),
    'reactions', coalesce((select jsonb_object_agg(r.kind, r.n) from public.live_reactions r
                            where r.stream_id = v_s.id), '{}'::jsonb),
    'winners', public._live_winners(v_s.id),
    'fans', public._live_top(p_phone, v_s.id, 50),
    'can_gift', v_s.host = p_phone and v_s.gifted_at is null
                and (v_s.status = 'live' or v_s.ended_at > now() - interval '1 day'),
    'sold', (select count(*) from public.coupon_redemptions r where r.stream_id = v_s.id and not r.gift),
    'sales', coalesce((
      select jsonb_agg(jsonb_build_object('id', x.id, 'name', regexp_replace(trim(m.name), '\s+', ' ', 'g'),
                         'coupon', c.title, 'points', x.points, 'gift', x.gift, 'at', x.created_at,
                         'used', x.used_at is not null) order by x.created_at desc)
        from (select * from public.coupon_redemptions r where r.stream_id = v_s.id
               order by r.created_at desc limit 300) x
        join public.coupons c on c.id = x.coupon_id
        join public.members m on m.phone = x.phone), '[]'::jsonb),
    'talked', coalesce((
      select jsonb_agg(regexp_replace(trim(m.name), '\s+', ' ', 'g') order by sp.updated_at)
        from public.live_speakers sp join public.members m on m.phone = sp.phone
       where sp.stream_id = v_s.id and sp.rev > 0), '[]'::jsonb),
    'polls', coalesce((
      select jsonb_agg(jsonb_build_object('question', p.question, 'options', to_jsonb(p.options),
                         'votes', (select jsonb_agg((select count(*) from public.live_poll_votes v
                                                      where v.poll_id = p.id and v.choice = g.i) order by g.i)
                                     from generate_series(1, cardinality(p.options)) as g (i))) order by p.created_at)
        from public.live_polls p where p.stream_id = v_s.id), '[]'::jsonb),
    'comments_n', (select count(*) from public.live_comments c where c.stream_id = v_s.id and c.hidden_at is null),
    'comments', coalesce((
      select jsonb_agg(jsonb_build_object('id', x.id, 'name', m.name, 'body', x.body) order by x.id)
        from (select * from public.live_comments c where c.stream_id = v_s.id and c.hidden_at is null
               order by c.id desc limit 300) x
        join public.members m on m.phone = x.phone), '[]'::jsonb));
end;
$$;

create or replace function public.my_live_activity(p_phone text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  perform public._live_me(p_phone);
  return (
    select jsonb_build_object('streams', count(*), 'seconds', coalesce(sum(v.seconds), 0),
             'taps', coalesce(sum(v.taps), 0), 'points', coalesce(sum(v.points), 0))
      from public.live_viewers v where v.phone = p_phone)
    || jsonb_build_object('items', coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', s.id, 'title', s.title, 'at', v.joined_at, 'seconds', v.seconds, 'taps', v.taps, 'points', v.points,
             'host', jsonb_build_object('id', m.id, 'name', regexp_replace(trim(m.name), '\s+', ' ', 'g'),
                                        'avatar', coalesce(m.avatar, '')),
             'coupons', coalesce((select jsonb_agg(c.title order by r.created_at)
                                    from public.coupon_redemptions r join public.coupons c on c.id = r.coupon_id
                                   where r.stream_id = s.id and r.phone = p_phone), '[]'::jsonb),
             'won', coalesce((select jsonb_agg(r.reward_title order by r.drawn_at)
                                from public.live_draws d join public.draw_rounds r on r.id = d.round_id
                                join public.draw_winners w on w.round_id = r.id and w.phone = p_phone
                               where d.stream_id = s.id), '[]'::jsonb)) order by v.joined_at desc)
      from (select * from public.live_viewers x where x.phone = p_phone order by x.joined_at desc limit 100) v
      join public.live_streams s on s.id = v.stream_id
      join public.members m on m.phone = s.host), '[]'::jsonb));
end;
$$;

do $$
declare
  f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p
            where p.pronamespace = 'public'::regnamespace
              and p.proname in ('_live_mark_sale', '_live_mark_draw', '_live_taps', '_live_mine', '_live_own_coupon',
                '_live_coupon_reset', '_live_goal_check', '_live_again_from', '_live_again_entry', '_live_extra', '_live_winners',
                '_live_seconds', '_run_draw', 'live_coupon_timer', 'live_goal', 'live_poll', 'live_poll_close',
                'live_poll_vote', 'live_again', 'live_gift', 'live_history', 'live_summary', 'my_live_activity') loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    if f::text !~ '^_' then
      execute format('grant execute on function %s to anon, authenticated', f);
    end if;
  end loop;
end $$;
notify pgrst, 'reload schema';

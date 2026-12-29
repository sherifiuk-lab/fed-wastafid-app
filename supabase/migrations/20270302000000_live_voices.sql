-- «البث المباشر»: voices, points and prizes.
--   * up to live_speakers (2) viewers talk with the host, sound only. Asked by the viewer
--     (live_speak_ask) or offered by the host (live_speak_host); either way the viewer opens the
--     microphone themselves (live_speak_ticket), and everyone hears it (live_hear_ticket).
--   * taps are counted per viewer: live_fans() ranks them, live_state() carries the top three.
--   * taps and time watched earn points (sources live_like and live_watch in «مصادر النقاط»):
--     points_per_live_like for every live_taps_per_point taps, points_per_live_watch for every
--     live_watch_minutes minutes, together at most live_daily_points_cap a Cairo day. They convert
--     to money like the other earned points.
--   * the host pins one of their prizes (live_pin_reward) and viewers join its draw while
--     watching; its wheel can take the whole screen (live_show_draw), filling up as they join, and
--     the host can start the draw (live_draw_now) without waiting for its time. The draw itself is
--     untouched: same rounds, same winners chosen by _run_draw().
-- Re-runnable.

insert into public.settings (key, value) values
  ('live_speakers', '2'::jsonb),
  ('points_per_live_like', '1'::jsonb), ('live_taps_per_point', '100'::jsonb),
  ('points_per_live_watch', '1'::jsonb), ('live_watch_minutes', '10'::jsonb),
  ('live_daily_points_cap', '10'::jsonb)
on conflict (key) do nothing;

-- *_steps: how many whole portions were settled already; points: what this broadcast paid.
alter table public.live_viewers add column if not exists taps integer not null default 0;
alter table public.live_viewers add column if not exists tap_steps integer not null default 0;
alter table public.live_viewers add column if not exists watch_steps integer not null default 0;
alter table public.live_viewers add column if not exists points integer not null default 0;

alter table public.live_streams add column if not exists
  reward_id uuid references public.rewards (id) on delete set null;
alter table public.live_streams add column if not exists draw_on boolean not null default false;
create index if not exists live_streams_reward_idx on public.live_streams (reward_id) where reward_id is not null;

create table if not exists public.live_speakers (
  stream_id   uuid not null references public.live_streams (id) on delete cascade,
  phone       text not null references public.members (phone) on delete cascade on update cascade,
  -- asked by the viewer; allowed or invited by the host; on: talking; off: refused, left or removed.
  status      text not null check (status in ('asked', 'allowed', 'invited', 'on', 'off')),
  -- The speaker's connection at Cloudflare; rev goes up when it is replaced.
  sfu_session text not null default '',
  rev         integer not null default 0,
  updated_at  timestamptz not null default now(),
  primary key (stream_id, phone)
);
create index if not exists live_speakers_phone_idx on public.live_speakers (phone);
alter table public.live_speakers enable row level security;
drop policy if exists "live_speakers: admin all" on public.live_speakers;
create policy "live_speakers: admin all" on public.live_speakers
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- speak: this member's microphone; hear: this member's voice, for somebody else.
alter table public.live_tickets add column if not exists
  phone text references public.members (phone) on delete cascade on update cascade;
create index if not exists live_tickets_phone_idx on public.live_tickets (phone) where phone is not null;
alter table public.live_tickets drop constraint if exists live_tickets_kind_check;
alter table public.live_tickets add constraint live_tickets_kind_check
  check (kind in ('host', 'watch', 'close', 'speak', 'hear'));

-- ---------------------------------------------------------------------------
-- Points
-- ---------------------------------------------------------------------------

create or replace function public._points_sources()
returns jsonb language sql stable security definer set search_path to 'public' as $$
  select jsonb_agg(jsonb_build_object(
           'key', s.key,
           'on', public._setting_int('points_on_' || s.key, 1) = 1,
           'points', greatest(0, public._setting_int(s.amount_key, s.def)))
         order by s.ord)
    from (values (1, 'contacts', 'points_per_contact', 1),
                 (2, 'share', 'points_per_share', 1),
                 (3, 'link_open', 'points_per_open', 1),
                 (4, 'referral', 'points_per_signup', 5),
                 (5, 'checkin', 'points_per_checkin', 1),
                 (6, 'presence', 'presence_points', 1),
                 (7, 'birthday', 'birthday_points', 5),
                 (8, 'birthday_gift', 'birthday_gift_points', 10),
                 (9, 'post', 'points_per_post', 5),
                 (10, 'comment', 'points_per_comment', 3),
                 (11, 'post_share', 'points_per_post_share', 3),
                 (12, 'live_like', 'points_per_live_like', 1),
                 (13, 'live_watch', 'points_per_live_watch', 1)) as s(ord, key, amount_key, def);
$$;

create or replace function public._points_gate()
returns trigger language plpgsql security definer set search_path to 'public' as $$
declare
  v_reason text;
begin
  if new.points > old.points then
    v_reason := public._points_reason(false, old.pin_hash is null);
    if v_reason in ('contacts', 'share', 'link_open', 'referral', 'checkin', 'presence', 'birthday',
                    'birthday_gift', 'post', 'comment', 'post_share', 'live_like', 'live_watch')
       and not public._points_on(v_reason) then
      new.points := old.points;
    end if;
  end if;
  return new;
end;
$$;

create or replace function public._convertible_points(p_phone text)
returns integer language sql stable security definer set search_path to 'public' as $$
  select greatest(0, least(
    (select m.points from public.members m where m.phone = p_phone),
    coalesce((select sum(l.delta) from public.points_ledger l
               where l.phone = p_phone and l.delta > 0
                 and l.reason in ('presence', 'checkin', 'link_open', 'contacts', 'share', 'referral',
                                  'post', 'comment', 'post_share', 'live_like', 'live_watch')), 0)
    - coalesce((select -sum(l.delta) from public.points_ledger l
                 where l.phone = p_phone and l.reason = 'cashout'), 0)))::integer;
$$;

create or replace function public._live_points_today(p_phone text)
returns integer language sql stable security definer set search_path = public as $$
  select coalesce(sum(l.delta), 0)::integer from public.points_ledger l
   where l.phone = p_phone and l.reason in ('live_like', 'live_watch')
     and l.created_at >= public._cairo_day_start();
$$;

-- Pays the whole portions of taps and minutes that were not settled yet. A portion past the
-- day's limit, or made while its source is off, is settled for nothing.
create or replace function public._live_pay(p_phone text, p_stream uuid)
returns void language plpgsql volatile security definer set search_path = public as $$
declare
  v       public.live_viewers;
  v_likes integer;
  v_watch integer;
  v_left  integer;
  v_pts   integer;
  r       record;
begin
  select * into v from public.live_viewers where stream_id = p_stream and phone = p_phone;
  v_likes := v.taps / greatest(1, public._setting_int('live_taps_per_point', 100)) - v.tap_steps;
  v_watch := v.seconds / (60 * greatest(1, public._setting_int('live_watch_minutes', 10))) - v.watch_steps;
  if v.phone is null or (v_likes <= 0 and v_watch <= 0) then
    return;
  end if;
  update public.live_viewers
     set tap_steps = tap_steps + greatest(0, v_likes), watch_steps = watch_steps + greatest(0, v_watch)
   where stream_id = p_stream and phone = p_phone;
  if not exists (select 1 from public.members m where m.phone = p_phone and m.pin_hash is not null) then
    return;
  end if;
  -- Two broadcasts open at once share one daily limit.
  perform pg_advisory_xact_lock(hashtext('live_pay:' || p_phone));
  v_left := public._setting_int('live_daily_points_cap', 10) - public._live_points_today(p_phone);
  for r in select * from (values ('live_like', v_likes), ('live_watch', v_watch)) x(kind, steps) where steps > 0 loop
    v_pts := case when public._points_on(r.kind)
                  then least(r.steps * public._setting_int('points_per_' || r.kind, 1), v_left) else 0 end;
    if v_pts > 0 then
      perform set_config('fw.points_reason', r.kind, true);
      update public.members set points = points + v_pts where phone = p_phone;
      perform set_config('fw.points_reason', '', true);
      update public.live_viewers set points = points + v_pts where stream_id = p_stream and phone = p_phone;
      v_left := v_left - v_pts;
    end if;
  end loop;
end;
$$;

-- Taps are gathered on the phone and sent together, every two seconds at most.
create or replace function public.live_react(p_phone text, p_stream uuid, p_kind text, p_n integer)
returns void language plpgsql volatile security definer set search_path = public as $$
declare
  v_n integer := least(greatest(coalesce(p_n, 1), 1), 20);
begin
  perform public._live_me(p_phone);
  if coalesce(p_kind, '') not in ('heart', 'like', 'laugh', 'wow', 'fire') then
    raise exception 'تفاعل مش معروف';
  end if;
  update public.live_viewers v set reacted_at = now(), taps = v.taps + v_n
    from public.live_streams s
   where v.stream_id = p_stream and v.phone = p_phone and not v.kicked
     and s.id = v.stream_id and s.status = 'live'
     and (v.reacted_at is null or v.reacted_at < now() - interval '1 second');
  if not found then
    return;
  end if;
  insert into public.live_reactions as r (stream_id, kind, n) values (p_stream, p_kind, v_n)
  on conflict (stream_id, kind) do update set n = r.n + excluded.n;
  perform public._live_pay(p_phone, p_stream);
end;
$$;

-- Who tapped most. Nobody sees somebody they blocked, or who blocked them.
create or replace function public._live_top(p_me text, p_stream uuid, p_limit integer)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'name', regexp_replace(trim(m.name), '\s+', ' ', 'g'),
                    'avatar', coalesce(m.avatar, ''), 'taps', v.taps, 'mine', v.phone = p_me)
                  order by v.taps desc, v.joined_at), '[]'::jsonb)
    from (select x.* from public.live_viewers x
           where x.stream_id = p_stream and x.taps > 0 and not x.kicked
             and not exists (select 1 from public.member_blocks b
                              where (b.blocker = x.phone and b.blocked = p_me)
                                 or (b.blocker = p_me and b.blocked = x.phone))
           order by x.taps desc, x.joined_at limit p_limit) v
    join public.members m on m.phone = v.phone;
$$;

create or replace function public.live_fans(p_phone text, p_stream uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_host text;
begin
  perform public._live_me(p_phone);
  select s.host into v_host from public.live_streams s where s.id = p_stream;
  if v_host is null or not public._live_visible(p_phone, v_host) then
    raise exception 'البث ده خلص';
  end if;
  return jsonb_build_object(
    'fans', public._live_top(p_phone, p_stream, 50),
    'taps', coalesce((select v.taps from public.live_viewers v where v.stream_id = p_stream and v.phone = p_phone), 0),
    'points', coalesce((select v.points from public.live_viewers v where v.stream_id = p_stream and v.phone = p_phone), 0),
    'today', public._live_points_today(p_phone),
    'cap', public._setting_int('live_daily_points_cap', 10),
    'like', case when public._points_on('live_like') then public._setting_int('points_per_live_like', 1) else 0 end,
    'per_taps', greatest(1, public._setting_int('live_taps_per_point', 100)),
    'watch', case when public._points_on('live_watch') then public._setting_int('points_per_live_watch', 1) else 0 end,
    'per_minutes', greatest(1, public._setting_int('live_watch_minutes', 10)));
end;
$$;

-- ---------------------------------------------------------------------------
-- Voices
-- ---------------------------------------------------------------------------

-- Still in the broadcast (they ask for its state every few seconds).
create or replace function public._live_here(p_stream uuid, p_phone text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.live_viewers v
                  where v.stream_id = p_stream and v.phone = p_phone and not v.kicked
                    and v.last_at > now() - interval '25 seconds');
$$;

-- Raises when others already hold every place; the row lock on the broadcast makes two wait in turn.
create or replace function public._live_speak_room(p_stream uuid, p_but text)
returns void language plpgsql volatile security definer set search_path = public as $$
declare
  v_max integer := least(2, public._setting_int('live_speakers', 2));
begin
  perform 1 from public.live_streams where id = p_stream and status = 'live' for update;
  if not found then
    raise exception 'البث ده خلص';
  end if;
  if v_max < 1 then
    raise exception 'الكلام في البث مقفول دلوقتي';
  end if;
  if (select count(*) from public.live_speakers s
       where s.stream_id = p_stream and s.phone <> p_but and s.status = 'on'
         and public._live_here(p_stream, s.phone)) >= v_max then
    raise exception 'المكان كامل، استنى لما حد يخلص كلامه';
  end if;
end;
$$;

-- The viewer: true asks to talk; false takes it back, says no to an invitation, or stops talking.
create or replace function public.live_speak_ask(p_phone text, p_stream uuid, p_on boolean)
returns void language plpgsql volatile security definer set search_path = public as $$
declare
  v public.live_speakers;
begin
  perform public._live_me(p_phone);
  if not coalesce(p_on, false) then
    update public.live_speakers set status = 'off', updated_at = now()
     where stream_id = p_stream and phone = p_phone and status <> 'off';
    return;
  end if;
  if public._setting_int('live_speakers', 2) < 1 then
    raise exception 'الكلام في البث مقفول دلوقتي';
  end if;
  if not public._live_here(p_stream, p_phone)
     or not exists (select 1 from public.live_streams s where s.id = p_stream and s.status = 'live'
                       and public._live_visible(p_phone, s.host)) then
    raise exception 'البث ده خلص';
  end if;
  select * into v from public.live_speakers where stream_id = p_stream and phone = p_phone for update;
  if v.status in ('asked', 'allowed', 'invited', 'on') then
    return;
  end if;
  if v.updated_at > now() - interval '30 seconds' then
    raise exception 'استنى نص دقيقة واطلب تاني';
  end if;
  insert into public.live_speakers (stream_id, phone, status) values (p_stream, p_phone, 'asked')
  on conflict (stream_id, phone) do update set status = 'asked', updated_at = now();
end;
$$;

-- The host: yes to somebody who asked, or an invitation; no refuses, or takes the microphone away.
create or replace function public.live_speak_host(p_phone text, p_stream uuid, p_member uuid, p_yes boolean)
returns void language plpgsql volatile security definer set search_path = public as $$
declare
  v_who text;
begin
  perform public._live_me(p_phone);
  select m.phone into v_who from public.members m
    join public.live_streams s on s.id = p_stream and s.host <> m.phone and s.status = 'live'
   where m.id = p_member and (s.host = p_phone or (public.is_admin() and not coalesce(p_yes, false)));
  if v_who is null then
    raise exception 'مش مسموح';
  end if;
  if not coalesce(p_yes, false) then
    update public.live_speakers set status = 'off', updated_at = now() where stream_id = p_stream and phone = v_who;
    return;
  end if;
  if not public._live_here(p_stream, v_who) then
    raise exception 'خرج من البث';
  end if;
  perform public._live_speak_room(p_stream, v_who);
  insert into public.live_speakers as x (stream_id, phone, status) values (p_stream, v_who, 'invited')
  on conflict (stream_id, phone) do update
     set status = case x.status when 'asked' then 'allowed' when 'off' then 'invited' else x.status end,
         updated_at = now();
end;
$$;

-- For the host: who asked, and who else is here to be invited.
create or replace function public.live_speak_list(p_phone text, p_stream uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  perform public._live_me(p_phone);
  if not exists (select 1 from public.live_streams where id = p_stream and host = p_phone) then
    raise exception 'مش مسموح';
  end if;
  return (
    select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'name', regexp_replace(trim(m.name), '\s+', ' ', 'g'),
                      'avatar', coalesce(m.avatar, ''), 'status', coalesce(x.status, 'off'))
                    order by x.status is distinct from 'asked', x.updated_at, x.taps desc), '[]'::jsonb)
      from (select v.phone, v.taps, s.status, case when s.status = 'asked' then s.updated_at end as updated_at
              from public.live_viewers v
              left join public.live_speakers s on s.stream_id = v.stream_id and s.phone = v.phone
             where v.stream_id = p_stream and not v.kicked and v.last_at > now() - interval '25 seconds'
             order by s.status is distinct from 'asked', v.taps desc limit 60) x
      join public.members m on m.phone = x.phone);
end;
$$;

create or replace function public._live_voice_ticket(p_kind text, p_stream uuid, p_phone text)
returns uuid language plpgsql volatile security definer set search_path = public as $$
declare
  v_id uuid := public._live_ticket(p_kind, p_stream);
begin
  update public.live_tickets set phone = p_phone where id = v_id;
  return v_id;
end;
$$;

-- My microphone, once the host said yes (again after a cut).
create or replace function public.live_speak_ticket(p_phone text, p_stream uuid)
returns uuid language plpgsql volatile security definer set search_path = public as $$
begin
  perform public._live_me(p_phone);
  if not public._live_here(p_stream, p_phone)
     or not exists (select 1 from public.live_speakers
                     where stream_id = p_stream and phone = p_phone and status in ('allowed', 'invited', 'on')) then
    raise exception 'صاحب البث لسه ماوافقش';
  end if;
  perform public._live_speak_room(p_stream, p_phone);
  return public._live_voice_ticket('speak', p_stream, p_phone);
end;
$$;

-- Somebody's voice, for whoever is in the broadcast.
create or replace function public.live_hear_ticket(p_phone text, p_stream uuid, p_member uuid)
returns uuid language plpgsql volatile security definer set search_path = public as $$
declare
  v_who text;
begin
  perform public._live_me(p_phone);
  select sp.phone into v_who
    from public.live_speakers sp
    join public.members m on m.phone = sp.phone and m.id = p_member
    join public.live_streams s on s.id = sp.stream_id and s.status = 'live'
   where sp.stream_id = p_stream and sp.status = 'on' and sp.phone <> p_phone
     and (s.host = p_phone or public._live_here(p_stream, p_phone));
  if v_who is null then
    raise exception 'خلص كلامه';
  end if;
  return public._live_voice_ticket('hear', p_stream, v_who);
end;
$$;

-- By the Cloudflare function, with the speak ticket.
create or replace function public.live_spoke(p_ticket uuid, p_session text)
returns void language plpgsql volatile security definer set search_path = public as $$
declare
  v_t public.live_tickets;
begin
  if coalesce(p_session, '') !~ '^[A-Za-z0-9_-]{8,128}$' then
    raise exception 'بيانات البث غلط';
  end if;
  delete from public.live_tickets
   where id = p_ticket and kind = 'speak' and used_at > now() - interval '1 minute' returning * into v_t;
  if v_t.id is null then
    raise exception 'إذن البث انتهى، جرّب تاني';
  end if;
  perform public._live_speak_room(v_t.stream_id, v_t.phone);
  update public.live_speakers set status = 'on', sfu_session = p_session, rev = rev + 1, updated_at = now()
   where stream_id = v_t.stream_id and phone = v_t.phone and status in ('allowed', 'invited', 'on');
  if not found then
    raise exception 'صاحب البث لسه ماوافقش';
  end if;
end;
$$;

create or replace function public.claim_live_ticket(p_ticket uuid)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare
  v_t public.live_tickets;
  v_s public.live_streams;
  v_voice text;
begin
  update public.live_tickets set used_at = now()
   where id = p_ticket and used_at is null and expires_at > now() returning * into v_t;
  if v_t.id is null then
    raise exception 'إذن البث انتهى، جرّب تاني';
  end if;
  select * into v_s from public.live_streams where id = v_t.stream_id;
  if v_t.kind <> 'close' and v_s.status = 'ended' then
    raise exception 'البث ده خلص';
  end if;
  if v_t.kind = 'speak' then
    return jsonb_build_object('kind', v_t.kind, 'session', '', 'mids', '[]'::jsonb);
  end if;
  if v_t.kind = 'hear' then
    select sfu_session into v_voice from public.live_speakers
     where stream_id = v_t.stream_id and phone = v_t.phone and status = 'on';
    if v_voice is null then
      raise exception 'خلص كلامه';
    end if;
    return jsonb_build_object('kind', v_t.kind, 'session', v_voice, 'mids', '[]'::jsonb);
  end if;
  return jsonb_build_object('kind', v_t.kind, 'session', v_s.sfu_session, 'mids', v_s.mids);
end;
$$;

-- By the host or the admin: out of this broadcast, comments, voice and all.
create or replace function public.live_kick(p_phone text, p_stream uuid, p_member uuid)
returns void language plpgsql volatile security definer set search_path = public as $$
declare
  v_who text;
begin
  perform public._live_me(p_phone);
  select m.phone into v_who from public.members m
    join public.live_streams s on s.id = p_stream and s.host <> m.phone
   where m.id = p_member and (s.host = p_phone or public.is_admin());
  if v_who is null then
    raise exception 'مش مسموح';
  end if;
  update public.live_viewers set kicked = true where stream_id = p_stream and phone = v_who;
  update public.live_speakers set status = 'off', updated_at = now() where stream_id = p_stream and phone = v_who;
  update public.live_comments set hidden_at = now()
   where stream_id = p_stream and phone = v_who and hidden_at is null;
end;
$$;

-- ---------------------------------------------------------------------------
-- Prizes
-- ---------------------------------------------------------------------------

-- Is this prize's draw inside this broadcast? Counting down to a time before its end, or drawn
-- since it started.
create or replace function public._live_draw_ready(p_stream public.live_streams)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((
    select case r.status
             when 'counting' then r.draw_at <= p_stream.started_at
                                    + make_interval(mins => public._setting_int('live_minutes', 60))
             when 'drawn' then r.drawn_at >= p_stream.started_at
             else false end
      from public.draw_rounds r
     where r.reward_id = p_stream.reward_id and r.status <> 'cancelled'
     order by r.created_at desc limit 1), false);
$$;

create or replace function public._live_own_reward(p_phone text, p_reward uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.rewards w
                  where w.id = p_reward and (w.owner_phone = p_phone or public.is_admin()));
$$;

-- The prizes the host may pin: their own; the admin, any.
create or replace function public.live_my_rewards(p_phone text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  perform public._live_me(p_phone);
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', w.id, 'title', w.title, 'points', w.points,
             'status', coalesce(r.status, 'open'), 'min', w.min_participants, 'draw_at', r.draw_at,
             'joined', (select count(*) from public.draw_entries e where e.round_id = r.id))
             order by r.status is distinct from 'counting', w.sort_order, w.created_at)
      from public.rewards w
      left join lateral (select * from public.draw_rounds x where x.reward_id = w.id and x.status <> 'cancelled'
                          order by x.created_at desc limit 1) r on true
     where public._live_own_reward(p_phone, w.id)), '[]'::jsonb);
end;
$$;

-- null takes it off. Another prize starts with its draw off the screen.
create or replace function public.live_pin_reward(p_phone text, p_stream uuid, p_reward uuid)
returns void language plpgsql volatile security definer set search_path = public as $$
begin
  perform public._live_me(p_phone);
  if p_reward is not null and not public._live_own_reward(p_phone, p_reward) then
    raise exception 'الجايزة دي مش متاحة';
  end if;
  update public.live_streams
     set draw_on = draw_on and reward_id is not distinct from p_reward and p_reward is not null,
         reward_id = p_reward
   where id = p_stream and host = p_phone and status <> 'ended';
  if not found then
    raise exception 'البث ده خلص';
  end if;
end;
$$;

create or replace function public.live_show_draw(p_phone text, p_stream uuid, p_on boolean)
returns void language plpgsql volatile security definer set search_path = public as $$
declare
  v_s public.live_streams;
begin
  perform public._live_me(p_phone);
  select * into v_s from public.live_streams where id = p_stream and host = p_phone and status = 'live' for update;
  if v_s.id is null then
    raise exception 'البث ده خلص';
  end if;
  if coalesce(p_on, false) then
    if v_s.reward_id is null then
      raise exception 'ثبّت جايزة الأول';
    end if;
    -- The result stays for days: an old one is not this broadcast's draw.
    if (public._ensure_round(v_s.reward_id)).drawn_at < v_s.started_at then
      raise exception 'الجايزة دي اتسحبت قبل البث، استنى الجولة الجاية';
    end if;
  end if;
  update public.live_streams set draw_on = coalesce(p_on, false) where id = p_stream;
end;
$$;

-- «اسحب دلوقتي» from the broadcast: everyone sees ten seconds, then the wheel. The admin at any
-- time (like admin_draw_action); an advertiser only once their prize has its number of entrants.
create or replace function public.live_draw_now(p_phone text, p_stream uuid)
returns void language plpgsql volatile security definer set search_path = public as $$
declare
  v_s public.live_streams;
  v_r public.draw_rounds;
begin
  perform public._live_me(p_phone);
  select * into v_s from public.live_streams where id = p_stream and host = p_phone and status = 'live' for update;
  if v_s.id is null then
    raise exception 'البث ده خلص';
  end if;
  if v_s.reward_id is null or not public._live_own_reward(p_phone, v_s.reward_id) then
    raise exception 'الجايزة دي مش متاحة';
  end if;
  v_r := public._ensure_round(v_s.reward_id);
  select * into v_r from public.draw_rounds r where r.id = v_r.id for update;
  if v_r.status not in ('open', 'counting') then
    raise exception 'الجولة دي اتسحبت خلاص';
  end if;
  if not exists (select 1 from public.draw_entries e where e.round_id = v_r.id) then
    raise exception 'مفيش مشتركين لسه';
  end if;
  if v_r.status = 'open' then
    if not public.is_admin() then
      raise exception 'العدد لسه ما اكتملش';
    end if;
    -- now() here, the ten seconds after: a later time would start the full countdown and its notice.
    update public.draw_rounds set status = 'counting', draw_at = now() where id = v_r.id;
    v_r.draw_at := null;
  end if;
  if v_r.draw_at is null or v_r.draw_at > now() + interval '10 seconds' then
    update public.draw_rounds set draw_at = now() + interval '10 seconds' where id = v_r.id;
  end if;
  update public.live_streams set draw_on = true where id = p_stream;
end;
$$;

-- The pinned prize alone, as draws_overview() gives it, and who joined last. Runs a draw that is due.
create or replace function public.live_draw(p_phone text, p_stream uuid)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare
  v_reward uuid;
  v_r public.draw_rounds;
begin
  perform public._live_me(p_phone);
  select s.reward_id into v_reward from public.live_streams s where s.id = p_stream and s.status <> 'ended';
  if v_reward is null then
    return null;
  end if;
  v_r := public._ensure_round(v_reward);
  if v_r.status = 'counting' and v_r.draw_at <= now() then
    perform public._run_draw(v_r.id);
    select * into v_r from public.draw_rounds r where r.id = v_r.id;
  end if;
  return jsonb_build_object(
    'now', now(),
    'item', public._draw_item(v_r, p_phone),
    'points', (select m.points from public.members m where m.phone = p_phone),
    'newest', coalesce((
      select jsonb_agg(array_to_string((regexp_split_to_array(trim(e.name), '\s+'))[1:2], ' ') order by e.joined_at desc)
        from (select x.name, x.joined_at from public.draw_entries x
               where x.round_id = v_r.id order by x.joined_at desc limit 3) e), '[]'::jsonb));
end;
$$;

-- live_state() of 20270301000000 with the points, the top three, the voices and the prize.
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
                  and (c.expires_at is null or c.expires_at > now())),
    'comments', coalesce((
      select jsonb_agg(jsonb_build_object('id', c.id, 'body', c.body, 'mine', c.phone = p_phone,
                         'host', c.phone = v_s.host, 'member', m.id, 'name', m.name) order by c.id)
        from (select * from public.live_comments x
               where x.stream_id = p_stream and x.id > coalesce(p_after, 0) and x.hidden_at is null
               order by x.id desc limit 40) c
        join public.members m on m.phone = c.phone
       where not exists (select 1 from public.member_blocks b
                          where (b.blocker = c.phone and b.blocked = p_phone)
                             or (b.blocker = p_phone and b.blocked = c.phone))), '[]'::jsonb),
    'hidden', coalesce((
      select jsonb_agg(c.id) from public.live_comments c
       where c.stream_id = p_stream and c.hidden_at > now() - interval '1 minute'), '[]'::jsonb));
end;
$$;

do $$
declare
  f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p
            where p.pronamespace = 'public'::regnamespace
              and p.proname in ('_live_points_today', '_live_pay', '_live_top', '_live_here', '_live_speak_room',
                '_live_voice_ticket', 'live_fans', 'live_speak_ask', 'live_speak_host', 'live_speak_list',
                'live_speak_ticket', 'live_hear_ticket', 'live_spoke', '_live_draw_ready', '_live_own_reward',
                'live_my_rewards', 'live_pin_reward', 'live_show_draw',
                'live_draw_now', 'live_draw') loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    if f::text like 'live%' then
      execute format('grant execute on function %s to anon, authenticated', f);
    end if;
  end loop;
end $$;
notify pgrst, 'reload schema';

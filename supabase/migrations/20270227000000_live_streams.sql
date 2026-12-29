-- «البث المباشر»: approved advertisers and the admin broadcast from the phone's camera; every
-- member watches and comments. The video goes through Cloudflare Realtime (functions/api/live):
-- the database only says who may do what, with one-time tickets like the upload ones.
--
--   live_streams / live_viewers / live_comments / live_reports / live_tickets
--   live_now()             who is live, and whether I may broadcast
--   live_start()           a new broadcast and its ticket; live_host_ticket() another after a cut
--   live_join()            a ticket to watch (room for more? this month's allowance left?)
--   live_state()           every few seconds from everyone in it: still here, count, new comments
--   live_comment(), live_hide_comment(), live_kick(), live_report(), live_end()
--   claim_live_ticket(), live_published()   called by the Cloudflare function with the ticket
--   admin_live(), admin_live_set(), admin_live_stop()
--
-- Settings: live_on (0 until the owner turns it on; the admin can still try it), live_minutes,
-- live_viewers, live_month_minutes (minutes watched by everyone together; keeps the cost inside
-- Cloudflare's free 1,000 GB at about 7 MB a minute). Re-runnable.

insert into public.settings (key, value) values
  ('live_on', '0'::jsonb), ('live_minutes', '60'::jsonb),
  ('live_viewers', '100'::jsonb), ('live_month_minutes', '100000'::jsonb)
on conflict (key) do nothing;

create table if not exists public.live_streams (
  id           uuid primary key default gen_random_uuid(),
  host         text not null references public.members (phone) on delete cascade on update cascade,
  title        text not null default '' check (char_length(title) <= 80),
  status       text not null default 'preparing' check (status in ('preparing', 'live', 'ended')),
  -- The host's connection at Cloudflare; rev goes up when it is replaced after a cut.
  sfu_session  text not null default '',
  mids         jsonb not null default '[]'::jsonb,
  rev          integer not null default 0,
  created_at   timestamptz not null default now(),
  started_at   timestamptz,
  last_seen_at timestamptz not null default now(),
  ended_at     timestamptz,
  ended_by     text check (ended_by in ('host', 'admin', 'limit', 'lost')),
  peak         integer not null default 0
);
create index if not exists live_streams_open_idx on public.live_streams (created_at desc) where status <> 'ended';
create index if not exists live_streams_host_idx on public.live_streams (host, created_at desc);
create index if not exists live_streams_created_idx on public.live_streams (created_at desc);

create table if not exists public.live_viewers (
  stream_id uuid not null references public.live_streams (id) on delete cascade,
  phone     text not null references public.members (phone) on delete cascade on update cascade,
  joined_at timestamptz not null default now(),
  last_at   timestamptz not null default now(),
  seconds   integer not null default 0,
  kicked    boolean not null default false,
  primary key (stream_id, phone)
);
create index if not exists live_viewers_phone_idx on public.live_viewers (phone);

create table if not exists public.live_comments (
  id         bigint generated always as identity primary key,
  stream_id  uuid not null references public.live_streams (id) on delete cascade,
  phone      text not null references public.members (phone) on delete cascade on update cascade,
  body       text not null check (char_length(body) between 1 and 200),
  created_at timestamptz not null default now(),
  hidden_at  timestamptz
);
create index if not exists live_comments_stream_idx on public.live_comments (stream_id, id desc);
create index if not exists live_comments_phone_idx on public.live_comments (phone);

create table if not exists public.live_reports (
  stream_id  uuid not null references public.live_streams (id) on delete cascade,
  reporter   text not null references public.members (phone) on delete cascade on update cascade,
  reason     text not null default '' check (char_length(reason) <= 40),
  created_at timestamptz not null default now(),
  primary key (stream_id, reporter)
);
create index if not exists live_reports_reporter_idx on public.live_reports (reporter);

create table if not exists public.live_tickets (
  id         uuid primary key default gen_random_uuid(),
  kind       text not null check (kind in ('host', 'watch', 'close')),
  stream_id  uuid not null references public.live_streams (id) on delete cascade,
  expires_at timestamptz not null default now() + interval '1 minute',
  used_at    timestamptz
);
create index if not exists live_tickets_stream_idx on public.live_tickets (stream_id);

do $$
declare
  t text;
begin
  foreach t in array array['live_streams', 'live_viewers', 'live_comments', 'live_reports', 'live_tickets'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "%s: admin all" on public.%I', t, t);
    execute format('create policy "%s: admin all" on public.%I for all to authenticated '
                   'using (public.is_admin()) with check (public.is_admin())', t, t);
  end loop;
end $$;

create or replace function public._live_me(p_phone text)
returns void language plpgsql stable security definer set search_path = public as $$
begin
  if p_phone is null then
    raise exception 'انتهت الجلسة، سجّل الدخول مرة أخرى' using errcode = '28000';
  end if;
  perform public._require_me(p_phone);
end;
$$;

create or replace function public._live_can_host(p_phone text)
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_admin()
      or (public._setting_int('live_on', 0) = 1
          and exists (select 1 from public.members m where m.phone = p_phone and m.can_advertise));
$$;

-- Minutes watched this month (Cairo), all broadcasts together.
create or replace function public._live_month_used()
returns integer language sql stable security definer set search_path = public as $$
  select coalesce(sum(v.seconds) / 60, 0)::integer
    from public.live_streams s join public.live_viewers v on v.stream_id = s.id
   where s.created_at >= date_trunc('month', now() at time zone 'Africa/Cairo') at time zone 'Africa/Cairo';
$$;

create or replace function public._live_count(p_stream uuid)
returns integer language sql stable security definer set search_path = public as $$
  select count(*)::integer from public.live_viewers v
   where v.stream_id = p_stream and not v.kicked and v.last_at > now() - interval '20 seconds';
$$;

-- Ends what ran out of time and what lost its host. No cron: every call that matters runs it.
create or replace function public._live_sweep()
returns void language sql volatile security definer set search_path = public as $$
  update public.live_streams s
     set status = 'ended', ended_at = now(),
         ended_by = case when s.last_seen_at < now() - interval '60 seconds' then 'lost' else 'limit' end
   where s.status <> 'ended'
     and (s.last_seen_at < now() - interval '60 seconds'
          or s.started_at < now() - make_interval(mins => public._setting_int('live_minutes', 60)));
$$;

-- What a member may see: the host is not banned and nobody blocked anybody.
create or replace function public._live_visible(p_me text, p_host text)
returns boolean language sql stable security definer set search_path = public as $$
  select p_me = p_host
      or ((public._setting_int('live_on', 0) = 1 or public.is_admin())
          and not exists (select 1 from public.member_blocks b
                           where (b.blocker = p_host and b.blocked = p_me)
                              or (b.blocker = p_me and b.blocked = p_host))
          and not exists (select 1 from public.members m
                           where m.phone = p_host and m.banned_until > now()));
$$;

create or replace function public._live_ticket(p_kind text, p_stream uuid)
returns uuid language plpgsql volatile security definer set search_path = public as $$
declare
  v_id uuid;
begin
  delete from public.live_tickets where expires_at < now() - interval '10 minutes';
  insert into public.live_tickets (kind, stream_id) values (p_kind, p_stream) returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.live_now(p_phone text)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
begin
  perform public._live_me(p_phone);
  if exists (select 1 from public.live_streams where status <> 'ended') then
    perform public._live_sweep();
  end if;
  return jsonb_build_object(
    'can_host', public._live_can_host(p_phone),
    'minutes', public._setting_int('live_minutes', 60),
    'streams', coalesce((
      select jsonb_agg(jsonb_build_object('id', s.id, 'title', s.title, 'started_at', s.started_at,
                         'viewers', public._live_count(s.id), 'host', public._member_card(p_phone, s.host))
                       order by s.started_at)
        from public.live_streams s
       where s.status = 'live' and s.host <> p_phone and public._live_visible(p_phone, s.host)), '[]'::jsonb));
end;
$$;

create or replace function public.live_start(p_phone text, p_title text)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare
  v_id uuid;
begin
  perform public._live_me(p_phone);
  if not public._live_can_host(p_phone) then
    raise exception 'البث المباشر للإدارة والمعلنين بس';
  end if;
  perform pg_advisory_xact_lock(hashtext('live_start'));
  perform public._live_sweep();
  update public.live_streams set status = 'ended', ended_at = now(), ended_by = 'host'
   where host = p_phone and status <> 'ended';
  if public._live_month_used() >= public._setting_int('live_month_minutes', 100000) then
    raise exception 'رصيد البث بتاع الشهر ده خلص';
  end if;
  if (select count(*) from public.live_streams where status <> 'ended') >= 5 then
    raise exception 'فيه ٥ بثوث شغالة دلوقتي، جرّب بعد شوية';
  end if;
  if (select count(*) from public.live_streams
       where host = p_phone and created_at > now() - interval '1 day') >= 20 then
    raise exception 'وصلت للحد اليومي للبث، جرّب بكرة';
  end if;
  insert into public.live_streams (host, title)
  values (p_phone, left(regexp_replace(trim(coalesce(p_title, '')), '\s+', ' ', 'g'), 80)) returning id into v_id;
  return jsonb_build_object('id', v_id, 'ticket', public._live_ticket('host', v_id));
end;
$$;

create or replace function public.live_host_ticket(p_phone text, p_stream uuid)
returns uuid language plpgsql volatile security definer set search_path = public as $$
begin
  perform public._live_me(p_phone);
  perform public._live_sweep();
  if not exists (select 1 from public.live_streams
                  where id = p_stream and host = p_phone and status <> 'ended') then
    raise exception 'البث ده خلص';
  end if;
  return public._live_ticket('host', p_stream);
end;
$$;

create or replace function public.live_join(p_phone text, p_stream uuid)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare
  v_s public.live_streams;
begin
  perform public._live_me(p_phone);
  perform public._live_sweep();
  select * into v_s from public.live_streams where id = p_stream;
  if v_s.id is null or v_s.status <> 'live' or not public._live_visible(p_phone, v_s.host) then
    raise exception 'البث ده خلص';
  end if;
  if v_s.host = p_phone then
    raise exception 'ده البث بتاعك';
  end if;
  if exists (select 1 from public.live_viewers where stream_id = p_stream and phone = p_phone and kicked) then
    raise exception 'صاحب البث خرّجك منه';
  end if;
  if public._live_month_used() >= public._setting_int('live_month_minutes', 100000) then
    raise exception 'رصيد البث بتاع الشهر ده خلص';
  end if;
  if not exists (select 1 from public.live_viewers
                  where stream_id = p_stream and phone = p_phone and last_at > now() - interval '20 seconds')
     and public._live_count(p_stream) >= public._setting_int('live_viewers', 100) then
    raise exception 'البث كامل العدد، جرّب بعد شوية';
  end if;
  insert into public.live_viewers (stream_id, phone) values (p_stream, p_phone)
  on conflict (stream_id, phone) do update set last_at = now();
  update public.live_streams set peak = greatest(peak, public._live_count(p_stream)) where id = p_stream;
  return jsonb_build_object('ticket', public._live_ticket('watch', p_stream), 'title', v_s.title, 'rev', v_s.rev,
                            'host', public._member_card(p_phone, v_s.host));
end;
$$;

-- One small call every few seconds from everyone in the broadcast.
create or replace function public.live_state(p_phone text, p_stream uuid, p_after bigint default 0)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare
  v_s public.live_streams;
  v_kicked boolean := false;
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
     returning v.kicked into v_kicked;
    if v_kicked is distinct from false then
      return jsonb_build_object('status', case when v_kicked then 'kicked' else 'ended' end);
    end if;
  end if;
  return jsonb_build_object(
    'status', v_s.status, 'ended_by', v_s.ended_by, 'rev', v_s.rev, 'peak', v_s.peak,
    'viewers', public._live_count(p_stream),
    'left', greatest(0, public._setting_int('live_minutes', 60) * 60
                        - extract(epoch from now() - coalesce(v_s.started_at, now()))::integer),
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

create or replace function public.live_comment(p_phone text, p_stream uuid, p_body text)
returns void language plpgsql volatile security definer set search_path = public as $$
declare
  v_body text := left(regexp_replace(trim(coalesce(p_body, '')), '\s+', ' ', 'g'), 200);
begin
  perform public._live_me(p_phone);
  if v_body = '' then
    raise exception 'اكتب حاجة الأول';
  end if;
  if not exists (select 1 from public.live_streams s
                  where s.id = p_stream and s.status = 'live' and public._live_visible(p_phone, s.host)
                    and (s.host = p_phone or exists (select 1 from public.live_viewers v
                          where v.stream_id = s.id and v.phone = p_phone and not v.kicked))) then
    raise exception 'البث ده خلص';
  end if;
  if exists (select 1 from public.live_comments c
              where c.stream_id = p_stream and c.phone = p_phone and c.created_at > now() - interval '2 seconds') then
    raise exception 'استنى ثانيتين بين كل تعليق والتاني';
  end if;
  insert into public.live_comments (stream_id, phone, body) values (p_stream, p_phone, v_body);
end;
$$;

-- By its writer, the host or the admin.
create or replace function public.live_hide_comment(p_phone text, p_comment bigint)
returns void language plpgsql volatile security definer set search_path = public as $$
begin
  perform public._live_me(p_phone);
  update public.live_comments c set hidden_at = now()
    from public.live_streams s
   where c.id = p_comment and s.id = c.stream_id and c.hidden_at is null
     and (c.phone = p_phone or s.host = p_phone or public.is_admin());
  if not found then
    raise exception 'التعليق مش موجود';
  end if;
end;
$$;

-- By the host or the admin: out of this broadcast, comments and all.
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
  update public.live_comments set hidden_at = now()
   where stream_id = p_stream and phone = v_who and hidden_at is null;
end;
$$;

create or replace function public.live_report(p_phone text, p_stream uuid, p_reason text)
returns void language plpgsql volatile security definer set search_path = public as $$
begin
  perform public._live_me(p_phone);
  if not exists (select 1 from public.live_viewers where stream_id = p_stream and phone = p_phone) then
    raise exception 'البث ده خلص';
  end if;
  insert into public.live_reports (stream_id, reporter, reason)
  values (p_stream, p_phone, left(coalesce(p_reason, ''), 40)) on conflict do nothing;
end;
$$;

create or replace function public.live_end(p_phone text, p_stream uuid)
returns void language plpgsql volatile security definer set search_path = public as $$
begin
  perform public._live_me(p_phone);
  update public.live_streams set status = 'ended', ended_at = now(), ended_by = 'host'
   where id = p_stream and host = p_phone and status <> 'ended';
end;
$$;

-- The Cloudflare function calls these two; the ticket is the permission.
create or replace function public.claim_live_ticket(p_ticket uuid)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare
  v_t public.live_tickets;
  v_s public.live_streams;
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
  return jsonb_build_object('kind', v_t.kind, 'session', v_s.sfu_session, 'mids', v_s.mids);
end;
$$;

create or replace function public.live_published(p_ticket uuid, p_session text, p_mids jsonb)
returns void language plpgsql volatile security definer set search_path = public as $$
declare
  v_stream uuid;
begin
  if coalesce(p_session, '') !~ '^[A-Za-z0-9_-]{8,128}$' or jsonb_typeof(p_mids) is distinct from 'array'
     or jsonb_array_length(p_mids) not between 1 and 2 or length(p_mids::text) > 60 then
    raise exception 'بيانات البث غلط';
  end if;
  -- Used up here for good: one connection per ticket.
  delete from public.live_tickets
   where id = p_ticket and kind = 'host' and used_at > now() - interval '1 minute' returning stream_id into v_stream;
  update public.live_streams
     set sfu_session = p_session, mids = p_mids, rev = rev + 1, status = 'live',
         started_at = coalesce(started_at, now()), last_seen_at = now()
   where id = v_stream and status <> 'ended';
  if not found then
    raise exception 'البث ده خلص';
  end if;
end;
$$;

create or replace function public.admin_live()
returns jsonb language plpgsql volatile security definer set search_path = public as $$
begin
  if not public.is_admin() then
    raise exception 'غير مصرح' using errcode = '42501';
  end if;
  perform public._live_sweep();
  return jsonb_build_object(
    'on', public._setting_int('live_on', 0) = 1,
    'minutes', public._setting_int('live_minutes', 60),
    'viewers', public._setting_int('live_viewers', 100),
    'month_used', public._live_month_used(),
    'month_max', public._setting_int('live_month_minutes', 100000),
    'streams', coalesce((
      select jsonb_agg(jsonb_build_object('id', s.id, 'title', s.title, 'host', m.name, 'phone', s.host,
               'status', s.status, 'created_at', s.created_at, 'peak', s.peak,
               'viewers', public._live_count(s.id), 'ended_by', s.ended_by,
               'length', greatest(0, extract(epoch from coalesce(s.ended_at, now()) - s.started_at) / 60)::integer,
               'reports', (select count(*) from public.live_reports r where r.stream_id = s.id))
             order by s.status = 'ended', s.created_at desc)
        from (select * from public.live_streams x where x.status = 'live' or x.started_at is not null
               order by x.created_at desc limit 30) s
        join public.members m on m.phone = s.host), '[]'::jsonb));
end;
$$;

create or replace function public.admin_live_set(p_on boolean, p_minutes integer, p_viewers integer)
returns void language plpgsql volatile security definer set search_path = public as $$
begin
  if not public.is_admin() then
    raise exception 'غير مصرح' using errcode = '42501';
  end if;
  if coalesce(p_minutes not between 5 and 240, true) then
    raise exception 'مدة البث من ٥ لـ٢٤٠ دقيقة';
  end if;
  if coalesce(p_viewers not between 2 and 1000, true) then
    raise exception 'عدد المشاهدين من ٢ لـ١٠٠٠';
  end if;
  insert into public.settings (key, value) values
    ('live_on', to_jsonb(coalesce(p_on, false)::integer)),
    ('live_minutes', to_jsonb(p_minutes)), ('live_viewers', to_jsonb(p_viewers))
  on conflict (key) do update set value = excluded.value;
end;
$$;

-- Ends it here at once; the ticket lets the function cut the video at Cloudflare too.
create or replace function public.admin_live_stop(p_stream uuid)
returns uuid language plpgsql volatile security definer set search_path = public as $$
begin
  if not public.is_admin() then
    raise exception 'غير مصرح' using errcode = '42501';
  end if;
  update public.live_streams set status = 'ended', ended_at = now(), ended_by = 'admin'
   where id = p_stream and status <> 'ended';
  if not found then
    raise exception 'البث ده خلص';
  end if;
  return public._live_ticket('close', p_stream);
end;
$$;

do $$
declare
  f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p
            where p.pronamespace = 'public'::regnamespace
              and p.proname in ('_live_me', '_live_can_host', '_live_month_used', '_live_count', '_live_sweep',
                '_live_visible', '_live_ticket', 'live_now', 'live_start', 'live_host_ticket', 'live_join',
                'live_state', 'live_comment', 'live_hide_comment', 'live_kick', 'live_report', 'live_end',
                'claim_live_ticket', 'live_published', 'admin_live', 'admin_live_set', 'admin_live_stop') loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    if f::text like 'admin%' then
      execute format('grant execute on function %s to authenticated', f);
    elsif f::text not like '\_%' then
      execute format('grant execute on function %s to anon, authenticated', f);
    end if;
  end loop;
end $$;
notify pgrst, 'reload schema';

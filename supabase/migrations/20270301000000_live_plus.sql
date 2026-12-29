-- «البث المباشر», more of it:
--   * followers hear once when a broadcast starts (members' and advertisers' followers alike);
--   * hearts and other reactions, counted per broadcast (live_react);
--   * the host pins one of their coupons (live_pin_coupon) and one line of text (live_pin_note);
--   * a broadcast announced ahead (live_plan_create, live_plan_cancel) with «فكّرني» (live_remind);
--     send_live_reminders() runs every minute and tells whoever asked, 10 minutes before;
--   * live_now() says whether members can see broadcasts at all ('open').
-- Re-runnable.

alter table public.live_streams add column if not exists note text not null default '';
alter table public.live_streams add column if not exists coupon_id uuid references public.coupons (id) on delete set null;
alter table public.live_streams add column if not exists told_at timestamptz;
create index if not exists live_streams_coupon_idx on public.live_streams (coupon_id) where coupon_id is not null;
alter table public.live_viewers add column if not exists reacted_at timestamptz;

create table if not exists public.live_reactions (
  stream_id uuid not null references public.live_streams (id) on delete cascade,
  kind      text not null check (kind in ('heart', 'like', 'laugh', 'wow', 'fire')),
  n         integer not null default 0,
  primary key (stream_id, kind)
);

create table if not exists public.live_plans (
  id         uuid primary key default gen_random_uuid(),
  host       text not null references public.members (phone) on delete cascade on update cascade,
  title      text not null default '' check (char_length(title) <= 80),
  starts_at  timestamptz not null,
  created_at timestamptz not null default now(),
  -- The reminder went out.
  told_at    timestamptz,
  -- Cancelled, or the host went live.
  closed_at  timestamptz
);
create index if not exists live_plans_open_idx on public.live_plans (starts_at) where closed_at is null;
create index if not exists live_plans_host_idx on public.live_plans (host, created_at desc);

create table if not exists public.live_plan_reminders (
  plan_id uuid not null references public.live_plans (id) on delete cascade,
  phone   text not null references public.members (phone) on delete cascade on update cascade,
  primary key (plan_id, phone)
);
create index if not exists live_plan_reminders_phone_idx on public.live_plan_reminders (phone);

do $$
declare
  t text;
begin
  foreach t in array array['live_reactions', 'live_plans', 'live_plan_reminders'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "%s: admin all" on public.%I', t, t);
    execute format('create policy "%s: admin all" on public.%I for all to authenticated '
                   'using (public.is_admin()) with check (public.is_admin())', t, t);
  end loop;
end $$;

-- «حد بتتابعه بيبث» is muted with the other news of the people I follow.
create or replace function public._notif_category(p_kind text, p_data jsonb)
returns text
language sql
immutable
set search_path = public
as $$
  select case
    when coalesce(p_data, '{}'::jsonb) ? 'post' then 'posts'
    when coalesce(p_data, '{}'::jsonb) ?| array['follow', 'followback', 'live'] then 'follows'
    when p_kind = 'draw_win' then 'system'
    when p_kind like 'draw\_%' then 'draws'
    when p_kind = 'points' then 'points'
    when p_kind = 'ad_new' or coalesce(p_data, '{}'::jsonb) ? 'offer' then 'offers'
    when coalesce(p_data, '{}'::jsonb) ?| array['greeting', 'reminder', 'birthday'] then 'birthday'
    else 'system'
  end;
$$;

create or replace function public._notification_prefs()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_p   public.member_notification_prefs;
  v_now timestamp := now() at time zone 'Africa/Cairo';
  v_min int;
  v_end timestamptz;
begin
  if not new.push then
    return new;
  end if;
  -- «فكّرني»: the member asked for this one, at this time.
  if new.data ? 'live_plan' then
    return new;
  end if;
  select * into v_p from public.member_notification_prefs p where p.phone = new.phone;
  if not found then
    return new;
  end if;
  if public._notif_category(new.kind, new.data) = any (v_p.muted) then
    new.push := false;
    return new;
  end if;
  if v_p.quiet_on and v_p.quiet_from <> v_p.quiet_to then
    v_min := extract(hour from v_now)::int * 60 + extract(minute from v_now)::int;
    if (v_p.quiet_from < v_p.quiet_to and v_min >= v_p.quiet_from and v_min < v_p.quiet_to)
       or (v_p.quiet_from > v_p.quiet_to and (v_min >= v_p.quiet_from or v_min < v_p.quiet_to)) then
      -- «بدأ بث مباشر» means nothing in the morning: it stays in the list only.
      if new.data ? 'live' then
        new.push := false;
        return new;
      end if;
      v_end := ((v_now::date + case when v_min < v_p.quiet_to then 0 else 1 end)
                + make_interval(mins => v_p.quiet_to)) at time zone 'Africa/Cairo';
      new.push_at := greatest(coalesce(new.push_at, v_end), v_end);
    end if;
  end if;
  return new;
end;
$$;

-- Once per broadcast, and at most once an hour per host (one that is started again and again).
create or replace function public._live_started()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_plans uuid[];
  v_name  text := public._short_name(new.host);
begin
  -- The announced one this is: from an hour before its time to two hours after.
  with done as (
    update public.live_plans set closed_at = now()
     where host = new.host and closed_at is null
       and starts_at between now() - interval '2 hours' and now() + interval '1 hour'
    returning id)
  select coalesce(array_agg(id), '{}') into v_plans from done;
  if public._setting_int('live_on', 0) <> 1
     or exists (select 1 from public.live_streams s
                 where s.host = new.host and s.id <> new.id and s.told_at > now() - interval '1 hour') then
    return null;
  end if;
  update public.live_streams set told_at = now() where id = new.id;
  insert into public.user_notifications (phone, kind, title, body, data)
  select x.phone, 'system', '🔴 ' || v_name || ' بدأ بث مباشر',
         case when new.title = '' then 'ادخل اتفرج واكتب تعليقك' else new.title end,
         jsonb_build_object('live', new.id, 'route', '/live/' || new.id)
    from (select f.follower as phone from public.member_follows f where f.followee = new.host
          union select f.follower_phone from public.follows f where f.advertiser_phone = new.host
          union select r.phone from public.live_plan_reminders r where r.plan_id = any (v_plans)) x
    join public.members m on m.phone = x.phone
   where x.phone <> new.host
     and (m.banned_until is null or m.banned_until <= now())
     and not exists (select 1 from public.member_blocks b
                      where (b.blocker = new.host and b.blocked = x.phone)
                         or (b.blocker = x.phone and b.blocked = new.host));
  return null;
end;
$$;
drop trigger if exists live_streams_started on public.live_streams;
create trigger live_streams_started after update of started_at on public.live_streams
  for each row when (old.started_at is null and new.started_at is not null)
  execute function public._live_started();

create or replace function public._live_plans(p_me text)
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', p.id, 'title', p.title, 'starts_at', p.starts_at, 'host', public._member_card(p_me, p.host),
           'mine', p.host = p_me, 'can_cancel', p.host = p_me or public.is_admin(),
           'reminded', exists (select 1 from public.live_plan_reminders r where r.plan_id = p.id and r.phone = p_me),
           'waiting', (select count(*) from public.live_plan_reminders r where r.plan_id = p.id))
         order by p.starts_at), '[]'::jsonb)
    from (select * from public.live_plans x
           where x.closed_at is null and x.starts_at > now() - interval '30 minutes'
             and public._live_visible(p_me, x.host)
           order by x.starts_at limit 10) p;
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
    'open', public._setting_int('live_on', 0) = 1,
    'plans', public._live_plans(p_phone),
    'streams', coalesce((
      select jsonb_agg(jsonb_build_object('id', s.id, 'title', s.title, 'started_at', s.started_at,
                         'viewers', public._live_count(s.id), 'host', public._member_card(p_phone, s.host))
                       order by s.started_at)
        from public.live_streams s
       where s.status = 'live' and s.host <> p_phone and public._live_visible(p_phone, s.host)), '[]'::jsonb));
end;
$$;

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
    'note', v_s.note,
    'reactions', coalesce((select jsonb_object_agg(r.kind, r.n) from public.live_reactions r
                            where r.stream_id = p_stream), '{}'::jsonb),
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

-- Taps are gathered on the phone and sent together, every two seconds at most.
create or replace function public.live_react(p_phone text, p_stream uuid, p_kind text, p_n integer)
returns void language plpgsql volatile security definer set search_path = public as $$
begin
  perform public._live_me(p_phone);
  if coalesce(p_kind, '') not in ('heart', 'like', 'laugh', 'wow', 'fire') then
    raise exception 'تفاعل مش معروف';
  end if;
  update public.live_viewers v set reacted_at = now()
    from public.live_streams s
   where v.stream_id = p_stream and v.phone = p_phone and not v.kicked
     and s.id = v.stream_id and s.status = 'live'
     and (v.reacted_at is null or v.reacted_at < now() - interval '1 second');
  if not found then
    return;
  end if;
  insert into public.live_reactions as r (stream_id, kind, n)
  values (p_stream, p_kind, least(greatest(coalesce(p_n, 1), 1), 20))
  on conflict (stream_id, kind) do update set n = r.n + excluded.n;
end;
$$;

-- By the host, or the admin (to take a bad one down). Empty takes it off.
create or replace function public.live_pin_note(p_phone text, p_stream uuid, p_text text)
returns void language plpgsql volatile security definer set search_path = public as $$
begin
  perform public._live_me(p_phone);
  update public.live_streams
     set note = left(regexp_replace(trim(coalesce(p_text, '')), '\s+', ' ', 'g'), 260)
   where id = p_stream and status <> 'ended' and (host = p_phone or public.is_admin());
  if not found then
    raise exception 'البث ده خلص';
  end if;
end;
$$;

-- One of the host's own published coupons; null takes it off.
create or replace function public.live_pin_coupon(p_phone text, p_stream uuid, p_coupon uuid)
returns void language plpgsql volatile security definer set search_path = public as $$
begin
  perform public._live_me(p_phone);
  if p_coupon is not null and not exists (
       select 1 from public.coupons c
        where c.id = p_coupon and c.owner_phone = p_phone and c.status = 'published' and c.remaining > 0
          and (c.expires_at is null or c.expires_at > now())) then
    raise exception 'الكوبون ده مش متاح';
  end if;
  update public.live_streams set coupon_id = p_coupon
   where id = p_stream and host = p_phone and status <> 'ended';
  if not found then
    raise exception 'البث ده خلص';
  end if;
end;
$$;

create or replace function public.live_plan_create(p_phone text, p_title text, p_at timestamptz)
returns uuid language plpgsql volatile security definer set search_path = public as $$
declare
  v_id uuid;
begin
  perform public._live_me(p_phone);
  if not public._live_can_host(p_phone) then
    raise exception 'البث المباشر للإدارة والمعلنين بس';
  end if;
  if p_at is null or p_at < now() + interval '15 minutes' or p_at > now() + interval '30 days' then
    raise exception 'اختار ميعاد من بعد ربع ساعة لحد ٣٠ يوم';
  end if;
  perform pg_advisory_xact_lock(hashtext('live_plan:' || p_phone));
  if (select count(*) from public.live_plans
       where host = p_phone and closed_at is null and starts_at > now() - interval '30 minutes') >= 3 then
    raise exception 'عندك ٣ مواعيد، الغي واحد الأول';
  end if;
  if (select count(*) from public.live_plans
       where host = p_phone and created_at > now() - interval '1 day') >= 10 then
    raise exception 'وصلت للحد اليومي للمواعيد، جرّب بكرة';
  end if;
  insert into public.live_plans (host, title, starts_at)
  values (p_phone, left(regexp_replace(trim(coalesce(p_title, '')), '\s+', ' ', 'g'), 80), p_at)
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.live_plan_cancel(p_phone text, p_plan uuid)
returns void language plpgsql volatile security definer set search_path = public as $$
declare
  v_p public.live_plans;
begin
  perform public._live_me(p_phone);
  update public.live_plans set closed_at = now()
   where id = p_plan and closed_at is null and (host = p_phone or public.is_admin()) returning * into v_p;
  if v_p.id is null then
    raise exception 'الميعاد ده مش موجود';
  end if;
  insert into public.user_notifications (phone, kind, title, body, data)
  select r.phone, 'system', 'اتلغى بث ' || public._short_name(v_p.host), v_p.title,
         jsonb_build_object('live', v_p.id, 'route', '/khawater')
    from public.live_plan_reminders r where r.plan_id = v_p.id and r.phone <> p_phone;
end;
$$;

create or replace function public.live_remind(p_phone text, p_plan uuid, p_on boolean)
returns void language plpgsql volatile security definer set search_path = public as $$
begin
  perform public._live_me(p_phone);
  if not coalesce(p_on, false) then
    delete from public.live_plan_reminders where plan_id = p_plan and phone = p_phone;
    return;
  end if;
  if not exists (select 1 from public.live_plans p
                  where p.id = p_plan and p.closed_at is null and p.host <> p_phone
                    and p.starts_at > now() - interval '30 minutes'
                    and public._live_visible(p_phone, p.host)) then
    raise exception 'الميعاد ده مش موجود';
  end if;
  insert into public.live_plan_reminders (plan_id, phone) values (p_plan, p_phone) on conflict do nothing;
end;
$$;

-- Whoever asked, and the host.
create or replace function public.send_live_reminders()
returns integer language plpgsql volatile security definer set search_path = public as $$
declare
  p record;
  n integer := 0;
begin
  for p in
    update public.live_plans set told_at = now()
     where closed_at is null and told_at is null
       and starts_at between now() and now() + interval '10 minutes'
    returning *
  loop
    insert into public.user_notifications (phone, kind, title, body, data)
    select r.phone, 'system', '⏰ بث ' || public._short_name(p.host) || ' كمان شوية', p.title,
           jsonb_build_object('live_plan', p.id, 'live', p.id, 'route', '/khawater')
      from public.live_plan_reminders r
     where r.plan_id = p.id and public._setting_int('live_on', 0) = 1
       and not exists (select 1 from public.member_blocks b
                        where (b.blocker = p.host and b.blocked = r.phone)
                           or (b.blocker = r.phone and b.blocked = p.host));
    perform public._notify(p.host, 'system', '⏰ ميعاد البث بتاعك كمان شوية', p.title,
      jsonb_build_object('live_plan', p.id, 'live', p.id, 'route', '/live/new'), true);
    n := n + 1;
  end loop;
  return n;
end;
$$;

do $$
declare
  f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p
            where p.pronamespace = 'public'::regnamespace
              and p.proname in ('_live_started', '_live_plans', 'live_react', 'live_pin_note', 'live_pin_coupon',
                                'live_plan_create', 'live_plan_cancel', 'live_remind', 'send_live_reminders') loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    if f::text like 'live%' then
      execute format('grant execute on function %s to anon, authenticated', f);
    end if;
  end loop;
end $$;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('fw-live-reminders', '* * * * *', 'select public.send_live_reminders()');
  end if;
end $$;
notify pgrst, 'reload schema';

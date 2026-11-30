-- =====================================================================
-- Phase 6: member notifications on the server + push (HANDOFF §3.6, §7.4).
-- Idempotent.
--
-- Notifications are written by triggers, so no existing RPC changes:
--   points        a link open or a sign-up from my link earned points
--   draw_join     I joined a draw
--   draw_countdown the draw I joined is full; countdown started   (push)
--   draw_win      I won                                           (push)
--   draw_result   a draw I joined was drawn and I did not win
--   draw_refund   a draw I joined was restarted; points came back
--
-- Push: pg_cron calls dispatch_push() every minute; it asks the
-- `push-dispatch` Edge Function (supabase/functions) to send pending pushes
-- through FCM. Until the two Vault secrets below exist it does nothing.
-- =====================================================================

create table if not exists public.user_notifications (
  id         uuid        primary key default gen_random_uuid(),
  phone      text        not null,
  kind       text        not null,
  title      text        not null,
  body       text        not null default '',
  data       jsonb       not null default '{}'::jsonb,
  push       boolean     not null default false,
  pushed_at  timestamptz,
  read_at    timestamptz,
  created_at timestamptz not null default now(),
  constraint user_notifications_kind_check check (kind in (
    'points', 'draw_join', 'draw_countdown', 'draw_win', 'draw_result', 'draw_refund', 'system'))
);
create index if not exists user_notifications_phone_idx on public.user_notifications (phone, created_at desc);
create index if not exists user_notifications_pending_idx
  on public.user_notifications (created_at) where push and pushed_at is null;

-- Device tokens for push (FCM). A token is a device secret; members manage theirs through RPCs.
create table if not exists public.push_tokens (
  token      text        primary key,
  phone      text        not null,
  platform   text        not null,
  created_at timestamptz not null default now(),
  last_seen  timestamptz not null default now(),
  constraint push_tokens_platform_check check (platform in ('android', 'ios', 'web'))
);
create index if not exists push_tokens_phone_idx on public.push_tokens (phone);

alter table public.user_notifications enable row level security;
alter table public.push_tokens        enable row level security;

drop policy if exists "user_notifications: admin all" on public.user_notifications;
create policy "user_notifications: admin all" on public.user_notifications
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists "push_tokens: admin all" on public.push_tokens;
create policy "push_tokens: admin all" on public.push_tokens
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- ---------------------------------------------------------------------
-- Writing notifications
-- ---------------------------------------------------------------------

create or replace function public._notify(
  p_phone text, p_kind text, p_title text, p_body text, p_data jsonb default '{}'::jsonb, p_push boolean default false)
returns void
language sql
security definer
set search_path = public
as $$
  insert into public.user_notifications (phone, kind, title, body, data, push)
  values (p_phone, p_kind, p_title, p_body, coalesce(p_data, '{}'::jsonb), p_push);
$$;

create or replace function public._draw_route(p_round public.draw_rounds)
returns jsonb
language sql
immutable
set search_path = public
as $$
  select jsonb_build_object('round_id', p_round.id, 'reward_id', p_round.reward_id,
                            'route', '/rewards/draw/' || p_round.reward_id::text);
$$;

-- Points from a link open (awarded is set right after the open is recorded).
create or replace function public._notify_open_points()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.awarded > 0 and coalesce(old.awarded, 0) = 0 then
    perform public._notify(new.sharer_phone, 'points',
      'كسبت +' || new.awarded || ' نقطة',
      'حد فتح الرابط اللي بعته لشجرتك.',
      jsonb_build_object('route', '/'));
  end if;
  return new;
end;
$$;

drop trigger if exists ad_opens_notify on public.ad_opens;
create trigger ad_opens_notify
  after update of awarded on public.ad_opens
  for each row execute function public._notify_open_points();

create or replace function public._notify_signup_points()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.awarded > 0 then
    perform public._notify(new.inviter_phone, 'points',
      'كسبت +' || new.awarded || ' نقاط',
      'حد سجّل من رابطك وبقى في شجرتك.',
      jsonb_build_object('route', '/tree'));
  end if;
  return new;
end;
$$;

drop trigger if exists referral_signups_notify on public.referral_signups;
create trigger referral_signups_notify
  after insert on public.referral_signups
  for each row execute function public._notify_signup_points();

create or replace function public._notify_draw_entry()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_round public.draw_rounds;
begin
  select * into v_round from public.draw_rounds r where r.id = new.round_id;
  perform public._notify(new.phone, 'draw_join',
    'انضميت للسحب',
    'إنت دلوقتي في سحب «' || v_round.reward_title || '». هنبلغك أول ما يبدأ العد التنازلي.',
    public._draw_route(v_round));
  return new;
end;
$$;

drop trigger if exists draw_entries_notify on public.draw_entries;
create trigger draw_entries_notify
  after insert on public.draw_entries
  for each row execute function public._notify_draw_entry();

-- Round status changes: countdown started, drawn (win / result), cancelled (refund).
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

  -- A real countdown (admin "draw now" passes through counting with draw_at = now()).
  if new.status = 'counting' and old.status = 'open' and new.draw_at > now() + interval '1 minute' then
    for v_entry in select e.phone from public.draw_entries e where e.round_id = new.id loop
      perform public._notify(v_entry.phone, 'draw_countdown',
        '⏳ بدأ العد التنازلي',
        'العدد اكتمل في سحب «' || new.reward_title || '». السحب بعد 59 دقيقة، تابع العجلة!',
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

drop trigger if exists draw_rounds_notify on public.draw_rounds;
create trigger draw_rounds_notify
  after update of status on public.draw_rounds
  for each row execute function public._notify_draw_status();

-- ---------------------------------------------------------------------
-- Member RPCs (session required)
-- ---------------------------------------------------------------------

create or replace function public.my_notifications(p_phone text, p_limit integer default 50)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  perform public._require_me(p_phone);
  return jsonb_build_object(
    'unread', (select count(*) from public.user_notifications n where n.phone = p_phone and n.read_at is null),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', n.id, 'kind', n.kind, 'title', n.title, 'body', n.body, 'data', n.data,
               'created_at', n.created_at, 'read', n.read_at is not null)
             order by n.created_at desc)
        from (select * from public.user_notifications u
               where u.phone = p_phone
               order by u.created_at desc
               limit least(greatest(1, coalesce(p_limit, 50)), 200)) n), '[]'::jsonb));
end;
$$;

-- Marks the given notifications (or all of mine) as read. Returns how many changed.
create or replace function public.mark_notifications_read(p_phone text, p_ids uuid[] default null)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer;
begin
  perform public._require_me(p_phone);
  update public.user_notifications
     set read_at = now()
   where phone = p_phone and read_at is null and (p_ids is null or id = any (p_ids));
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- Saves this device's push token for the member (latest 10 devices kept).
create or replace function public.register_push_token(p_phone text, p_token text, p_platform text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public._require_me(p_phone);
  if coalesce(char_length(p_token), 0) not between 20 and 4096 or p_platform not in ('android', 'ios', 'web') then
    raise exception 'بيانات الإشعارات غير صالحة';
  end if;
  insert into public.push_tokens (token, phone, platform)
  values (p_token, p_phone, p_platform)
  on conflict (token) do update set phone = excluded.phone, platform = excluded.platform, last_seen = now();
  delete from public.push_tokens t
   where t.phone = p_phone
     and t.token not in (select k.token from public.push_tokens k
                          where k.phone = p_phone order by k.last_seen desc limit 10);
end;
$$;

-- Forgets a device token (logout). Knowing the token is enough: it never leaves the device.
create or replace function public.unregister_push_token(p_token text)
returns void
language sql
security definer
set search_path = public
as $$
  delete from public.push_tokens where token = p_token;
$$;

-- ---------------------------------------------------------------------
-- Push dispatch (pg_cron → pg_net → Edge Function → FCM)
--
-- Setup on a project (once, by the owner — never committed):
--   select vault.create_secret('https://<ref>.supabase.co', 'fw_project_url');
--   select vault.create_secret('<random string>', 'fw_push_dispatch_secret');
--   supabase secrets set PUSH_DISPATCH_SECRET=<same random string>
--   supabase secrets set FCM_SERVICE_ACCOUNT="$(cat service-account.json)"
--   supabase functions deploy push-dispatch --no-verify-jwt
-- ---------------------------------------------------------------------

create or replace function public.dispatch_push()
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_url    text;
  v_secret text;
begin
  if not exists (select 1 from public.user_notifications n
                  where n.push and n.pushed_at is null and n.created_at > now() - interval '1 day') then
    return false;
  end if;
  if to_regclass('vault.decrypted_secrets') is null or to_regprocedure('net.http_post(text,jsonb,jsonb,jsonb,integer)') is null then
    return false;
  end if;
  execute $q$select (select decrypted_secret from vault.decrypted_secrets where name = 'fw_project_url'),
                    (select decrypted_secret from vault.decrypted_secrets where name = 'fw_push_dispatch_secret')$q$
     into v_url, v_secret;
  if v_url is null or v_secret is null then
    return false;
  end if;
  execute 'select net.http_post(url := $1, body := $2, headers := $3)'
    using rtrim(v_url, '/') || '/functions/v1/push-dispatch',
          '{}'::jsonb,
          jsonb_build_object('Content-Type', 'application/json', 'x-dispatch-secret', v_secret);
  return true;
end;
$$;

do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_net') then
    create extension if not exists pg_net;
  end if;
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('fw-dispatch-push', '* * * * *', 'select public.dispatch_push()');
    perform cron.schedule('fw-prune-notifications', '17 3 * * *',
      $q$delete from public.user_notifications where created_at < now() - interval '90 days'$q$);
  end if;
end $$;

-- ---------------------------------------------------------------------
-- Privileges: internal helpers closed, member RPCs open (each checks the session).
-- ---------------------------------------------------------------------

revoke execute on function
  public._notify(text, text, text, text, jsonb, boolean),
  public._draw_route(public.draw_rounds),
  public._notify_open_points(),
  public._notify_signup_points(),
  public._notify_draw_entry(),
  public._notify_draw_status(),
  public.dispatch_push(),
  public.my_notifications(text, integer),
  public.mark_notifications_read(text, uuid[]),
  public.register_push_token(text, text, text),
  public.unregister_push_token(text)
from public, anon, authenticated;

grant execute on function
  public.my_notifications(text, integer),
  public.mark_notifications_read(text, uuid[]),
  public.register_push_token(text, text, text),
  public.unregister_push_token(text)
to anon, authenticated;

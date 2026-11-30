-- =====================================================================
-- Fed Wastafid — baseline schema (HANDOFF §6)
--
-- Final state of the production database after legacy updates 1–8,
-- consolidated into one migration. Behaviour, RPC names, argument lists,
-- return shapes and user-facing error messages are kept identical so the
-- old cached web clients keep working (HANDOFF §0 rule 6).
--
-- Idempotent: safe to run more than once (HANDOFF §0 rule 5).
-- Members never touch tables directly; everything goes through
-- security-definer RPCs. The member session token arrives in the
-- `x-fw-token` request header.
-- =====================================================================

create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------------
-- 1. Tables
-- ---------------------------------------------------------------------

create table if not exists public.admins (
  user_id uuid primary key references auth.users (id) on delete cascade
);

create table if not exists public.members (
  id            uuid        primary key default gen_random_uuid(),
  name          text        not null,
  phone         text        not null unique,
  invited_by    text,
  points        integer     not null default 1,
  is_new        boolean     not null default true,
  created_at    timestamptz not null default now(),
  avatar        text        not null default '',            -- data URL thumbnail (legacy)
  pin_hash      text,                                       -- bcrypt; null = not registered yet
  failed_logins integer     not null default 0,
  locked_until  timestamptz,
  governorate   text        not null default '',
  registered_at timestamptz,                                -- set by trigger when pin_hash first appears
  banned_until  timestamptz,
  ban_reason    text        not null default '',
  constraint members_name_check        check (char_length(name) between 1 and 80),
  constraint members_phone_check       check (phone ~ '^01[0125][0-9]{8}$'),
  constraint members_points_check      check (points >= 0),
  constraint members_avatar_size       check (char_length(avatar) <= 60000),
  constraint members_governorate_len   check (char_length(governorate) <= 40)
);
create index if not exists members_registered_idx
  on public.members (registered_at desc) where pin_hash is not null;

create table if not exists public.member_sessions (
  token_hash text        primary key,                       -- sha256(token) hex
  phone      text        not null,
  created_at timestamptz not null default now(),
  last_used  timestamptz not null default now()
);
create index if not exists member_sessions_phone_idx on public.member_sessions (phone);

create table if not exists public.contacts (
  owner_phone text        not null,
  phone       text        not null,
  name        text        not null default '',
  created_at  timestamptz not null default now(),
  primary key (owner_phone, phone)
);

create table if not exists public.ads (
  id          uuid        primary key default gen_random_uuid(),
  url         text        not null,
  link        text        not null default '',
  media_type  text        not null default '',
  sort_order  integer     not null default 0,
  created_at  timestamptz not null default now(),
  title       text        not null default '',
  description text        not null default '',
  expires_at  timestamptz,
  status      text        not null default 'published',
  constraint ads_media_type_check check (media_type in ('', 'image', 'video')),
  constraint ads_status_check     check (status in ('published', 'pending', 'rejected'))
);

create table if not exists public.ad_opens (
  id           bigserial   primary key,
  ad_key       text        not null default '',             -- ad uuid as text, '' = plain invite link
  sharer_phone text        not null,
  device_id    text        not null,
  ip_hash      text        not null,
  awarded      integer     not null default 0,
  created_at   timestamptz not null default now(),
  constraint ad_opens_sharer_phone_ad_key_device_id_key unique (sharer_phone, ad_key, device_id)
);
create index if not exists ad_opens_sharer_idx on public.ad_opens (sharer_phone, created_at desc);
create index if not exists ad_opens_ad_idx     on public.ad_opens (ad_key);

create table if not exists public.referral_signups (
  new_phone     text        primary key,
  inviter_phone text        not null,
  ip_hash       text        not null,
  awarded       integer     not null default 0,
  created_at    timestamptz not null default now()
);
create index if not exists referral_signups_inviter_idx
  on public.referral_signups (inviter_phone, created_at desc);

create table if not exists public.rewards (
  id               uuid        primary key default gen_random_uuid(),
  title            text        not null,
  description      text        not null default '',
  points           integer     not null,
  sort_order       integer     not null default 0,
  created_at       timestamptz not null default now(),
  min_participants integer     not null default 10,
  winners_count    integer     not null default 1,
  sponsor_name     text        not null default '',
  deduct_points    boolean     not null default true,
  constraint rewards_points_check check (points > 0),
  constraint rewards_draw_limits  check (min_participants between 1 and 100000
                                         and winners_count between 1 and 100)
);

-- Prize codes (one line per winner) and link: admins only, winners get theirs via my_prize().
create table if not exists public.reward_secrets (
  reward_id   uuid primary key references public.rewards (id) on delete cascade,
  prize_codes text not null default '',
  prize_link  text not null default ''
);

create table if not exists public.draw_rounds (
  id               uuid        primary key default gen_random_uuid(),
  reward_id        uuid        not null references public.rewards (id) on delete cascade,
  status           text        not null default 'open',
  reward_title     text        not null default '',
  points           integer     not null default 0,
  deduct_points    boolean     not null default true,
  min_participants integer     not null default 10,
  winners_count    integer     not null default 1,
  sponsor_name     text        not null default '',
  draw_at          timestamptz,
  drawn_at         timestamptz,
  created_at       timestamptz not null default now(),
  constraint draw_rounds_status_check check (status in ('open', 'counting', 'drawn', 'cancelled'))
);
create index if not exists draw_rounds_reward_idx on public.draw_rounds (reward_id, created_at desc);

create table if not exists public.draw_entries (
  round_id    uuid        not null references public.draw_rounds (id) on delete cascade,
  phone       text        not null,
  name        text        not null default '',
  points_paid integer     not null default 0,
  joined_at   timestamptz not null default now(),
  primary key (round_id, phone)
);

create table if not exists public.draw_winners (
  round_id   uuid        not null references public.draw_rounds (id) on delete cascade,
  rank       integer     not null,
  phone      text        not null,
  name       text        not null default '',
  prize_code text        not null default '',
  prize_link text        not null default '',
  claimed_at timestamptz,
  primary key (round_id, rank)
);

-- Legacy redemption system: kept read-only for history (HANDOFF §7.8).
create table if not exists public.claims (
  id           uuid        primary key default gen_random_uuid(),
  member_name  text        not null,
  member_phone text        not null,
  reward_id    uuid        references public.rewards (id) on delete set null,
  reward_title text        not null,
  points       integer     not null,
  status       text        not null default 'pending',
  created_at   timestamptz not null default now(),
  delivered_at timestamptz,
  constraint claims_status_check check (status in ('pending', 'delivered'))
);
create index if not exists claims_phone_idx on public.claims (member_phone);

create table if not exists public.admin_notifications (
  id         uuid        primary key default gen_random_uuid(),
  title      text        not null,
  body       text        not null default '',
  created_at timestamptz not null default now()
);

create table if not exists public.settings (
  key   text  primary key,
  value jsonb not null
);

-- ---------------------------------------------------------------------
-- 2. Admin check
-- ---------------------------------------------------------------------

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.admins a where a.user_id = auth.uid());
$$;

-- ---------------------------------------------------------------------
-- 3. Row Level Security
--    ads / rewards / settings: readable by everyone, writable by admins.
--    Everything else: admins only. Members go through RPCs.
-- ---------------------------------------------------------------------

do $$
declare
  t text;
begin
  foreach t in array array[
    'admins', 'members', 'member_sessions', 'contacts', 'ads', 'ad_opens', 'referral_signups',
    'rewards', 'reward_secrets', 'draw_rounds', 'draw_entries', 'draw_winners', 'claims',
    'admin_notifications', 'settings'
  ] loop
    execute format('alter table public.%I enable row level security', t);
  end loop;

  -- admins has no policy on purpose: only is_admin() reads it.
  foreach t in array array[
    'members', 'member_sessions', 'contacts', 'ad_opens', 'referral_signups', 'reward_secrets',
    'draw_rounds', 'draw_entries', 'draw_winners', 'claims', 'admin_notifications'
  ] loop
    execute format('drop policy if exists %I on public.%I', t || ': admin all', t);
    execute format(
      'create policy %I on public.%I for all to authenticated
         using (public.is_admin()) with check (public.is_admin())',
      t || ': admin all', t);
  end loop;

  foreach t in array array['ads', 'rewards', 'settings'] loop
    execute format('drop policy if exists %I on public.%I', t || ': admin write', t);
    execute format(
      'create policy %I on public.%I for all to authenticated
         using (public.is_admin()) with check (public.is_admin())',
      t || ': admin write', t);
  end loop;
end $$;

drop policy if exists "rewards: public read" on public.rewards;
create policy "rewards: public read" on public.rewards
  for select to anon, authenticated using (true);

drop policy if exists "settings: public read" on public.settings;
create policy "settings: public read" on public.settings
  for select to anon, authenticated using (true);

-- Visitors only see live published ads; admins see everything.
drop policy if exists "ads: public read" on public.ads;
create policy "ads: public read" on public.ads
  for select to anon, authenticated
  using ((status = 'published' and (expires_at is null or expires_at > now())) or public.is_admin());

-- ---------------------------------------------------------------------
-- 4. Settings helpers
-- ---------------------------------------------------------------------

create or replace function public._setting_int(p_key text, p_default integer)
returns integer
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (select (s.value #>> '{}')::integer
       from public.settings s
      where s.key = p_key and (s.value #>> '{}') ~ '^[0-9]{1,6}$'),
    p_default);
$$;

-- Salted sha256 of the caller IP (Cloudflare / proxy headers), used to rate-limit by network.
create or replace function public._ip_hash()
returns text
language sql
stable
security definer
set search_path = public, extensions
as $$
  with h as (select nullif(current_setting('request.headers', true), '')::json as j)
  select encode(extensions.digest(
           coalesce(nullif(h.j ->> 'cf-connecting-ip', ''),
                    nullif(split_part(h.j ->> 'x-forwarded-for', ',', 1), ''),
                    nullif(h.j ->> 'x-real-ip', ''),
                    'unknown') || ':fw',
           'sha256'), 'hex')
    from h;
$$;

-- ---------------------------------------------------------------------
-- 5. Member sessions (phone + PIN, token in `x-fw-token`)
-- ---------------------------------------------------------------------

create or replace function public._session_phone()
returns text
language sql
stable
security definer
set search_path = public, extensions
as $$
  select s.phone
    from public.member_sessions s
   where s.token_hash = encode(extensions.digest(
           coalesce(nullif(current_setting('request.headers', true), '')::json ->> 'x-fw-token', ''),
           'sha256'), 'hex')
   limit 1;
$$;

-- Every member RPC calls this first: the session must belong to p_phone and not be banned.
create or replace function public._require_me(p_phone text)
returns void
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_banned_until timestamptz;
begin
  if p_phone is null then
    return;
  end if;
  if public._session_phone() is distinct from p_phone then
    raise exception 'انتهت الجلسة، سجّل الدخول مرة أخرى' using errcode = '28000';
  end if;
  select m.banned_until into v_banned_until from public.members m where m.phone = p_phone;
  if v_banned_until is not null and v_banned_until > now() then
    raise exception 'حسابك موقوف مؤقتاً لحد %',
      to_char(v_banned_until at time zone 'Africa/Cairo', 'YYYY-MM-DD HH24:MI');
  end if;
end;
$$;

-- Issues a random 32-byte token, stores only its hash, keeps the 5 newest devices.
create or replace function public._new_session(p_phone text)
returns text
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_token text := encode(extensions.gen_random_bytes(32), 'hex');
begin
  insert into public.member_sessions (token_hash, phone)
  values (encode(extensions.digest(v_token, 'sha256'), 'hex'), p_phone);

  delete from public.member_sessions s
   where s.phone = p_phone
     and s.token_hash not in (select k.token_hash from public.member_sessions k
                               where k.phone = p_phone
                               order by k.created_at desc
                               limit 5);
  return v_token;
end;
$$;

create or replace function public._account_payload(p_phone text, p_token text)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
           'token', p_token, 'name', m.name, 'phone', m.phone, 'points', m.points,
           'invited_by', m.invited_by, 'avatar', m.avatar, 'governorate', m.governorate,
           'registered_at', m.registered_at)
    from public.members m
   where m.phone = p_phone;
$$;

create or replace function public._points_today(p_phone text)
returns integer
language sql
stable
security definer
set search_path = public
as $$
  select (coalesce((select sum(o.awarded) from public.ad_opens o
                     where o.sharer_phone = p_phone and o.created_at > date_trunc('day', now())), 0)
        + coalesce((select sum(r.awarded) from public.referral_signups r
                     where r.inviter_phone = p_phone and r.created_at > date_trunc('day', now())), 0)
         )::integer;
$$;

-- registered_at = the first moment the number gets a PIN.
create or replace function public._members_registered_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.pin_hash is not null and new.registered_at is null then
    new.registered_at := now();
  end if;
  return new;
end;
$$;

drop trigger if exists members_registered_at on public.members;
create trigger members_registered_at
  before insert or update of pin_hash on public.members
  for each row execute function public._members_registered_at();

-- ---------------------------------------------------------------------
-- 6. Account RPCs (anon)
-- ---------------------------------------------------------------------

create or replace function public.account_status(p_phone text)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'exists',  exists (select 1 from public.members m where m.phone = p_phone),
    'has_pin', exists (select 1 from public.members m where m.phone = p_phone and m.pin_hash is not null));
$$;

-- Pre-PIN registration. Not granted to clients any more; kept for parity with production.
create or replace function public.register_user(p_name text, p_phone text, p_invited_by text default null)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name text := left(trim(p_name), 80);
  v_rows integer;
begin
  if p_phone !~ '^01[0125][0-9]{8}$' then
    raise exception 'رقم الهاتف غير صالح';
  end if;

  insert into public.members (name, phone, invited_by)
  values (v_name, p_phone, nullif(left(trim(coalesce(p_invited_by, '')), 120), ''))
  on conflict (phone) do nothing;
  get diagnostics v_rows = row_count;

  if v_rows > 0 then
    insert into public.admin_notifications (title, body)
    values ('عضو جديد', v_name || ' (' || p_phone || ') انضم للتطبيق');
  end if;

  return (select m.points from public.members m where m.phone = p_phone);
end;
$$;

-- New account. A number that exists without a PIN (added earlier as a contact) can be taken
-- over by its owner. p_ref_phone = owner of the link the user came from (signup bonus).
create or replace function public.register_account(
  p_name text, p_phone text, p_invited_by text, p_pin text, p_ref_phone text default null)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_name     text    := left(trim(p_name), 80);
  v_bonus    integer := public._setting_int('points_per_signup', 5);
  v_cap      integer := public._setting_int('daily_points_cap', 20);
  v_ip       text    := public._ip_hash();
  v_award    integer := 0;
  v_existing public.members;
begin
  if coalesce(p_pin, '') !~ '^[0-9]{4,6}$' then
    raise exception 'الكود السري لازم يكون من 4 إلى 6 أرقام';
  end if;
  if p_phone !~ '^01[0125][0-9]{8}$' then
    raise exception 'رقم الهاتف غير صالح';
  end if;

  select * into v_existing from public.members m where m.phone = p_phone;
  if found and v_existing.pin_hash is not null then
    raise exception 'هذا الرقم مسجل بالفعل، ادخل بالكود السري الخاص به';
  end if;

  if found then
    update public.members
       set name = v_name,
           pin_hash = extensions.crypt(p_pin, extensions.gen_salt('bf', 8))
     where phone = p_phone;
  else
    insert into public.members (name, phone, invited_by, pin_hash)
    values (v_name, p_phone,
            nullif(left(trim(coalesce(p_invited_by, '')), 120), ''),
            extensions.crypt(p_pin, extensions.gen_salt('bf', 8)));
    insert into public.admin_notifications (title, body)
    values ('عضو جديد', v_name || ' (' || p_phone || ') انضم للتطبيق');
  end if;

  -- Referral bonus: once per new number, once per network per 24h, within the daily cap.
  if p_ref_phone is not null
     and p_ref_phone <> p_phone
     and exists (select 1 from public.members m where m.phone = p_ref_phone and m.pin_hash is not null)
     and not exists (select 1 from public.referral_signups r where r.new_phone = p_phone) then
    if v_bonus > 0
       and not exists (select 1 from public.referral_signups r
                        where r.inviter_phone = p_ref_phone and r.ip_hash = v_ip
                          and r.awarded > 0 and r.created_at > now() - interval '24 hours')
       and public._points_today(p_ref_phone) + v_bonus <= v_cap then
      v_award := v_bonus;
      update public.members set points = points + v_bonus where phone = p_ref_phone;
    end if;
    insert into public.referral_signups (new_phone, inviter_phone, ip_hash, awarded)
    values (p_phone, p_ref_phone, v_ip, v_award);
  end if;

  return public._account_payload(p_phone, public._new_session(p_phone));
end;
$$;

-- Errors are returned as {error} (not raised) so the failed-attempt counter is committed.
-- 5 wrong PINs lock the login for 15 minutes.
create or replace function public.login_account(p_phone text, p_pin text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_m public.members;
begin
  select * into v_m from public.members m where m.phone = p_phone;
  if not found or v_m.pin_hash is null then
    raise exception 'هذا الرقم غير مسجل، أنشئ حساباً جديداً';
  end if;

  if v_m.banned_until is not null and v_m.banned_until > now() then
    return jsonb_build_object('error',
      'حسابك موقوف مؤقتاً لحد '
      || to_char(v_m.banned_until at time zone 'Africa/Cairo', 'YYYY-MM-DD HH24:MI')
      || coalesce(' — ' || nullif(v_m.ban_reason, ''), ''));
  end if;

  if v_m.locked_until is not null and v_m.locked_until > now() then
    return jsonb_build_object('error',
      'محاولات كثيرة خاطئة، حاول بعد '
      || ceil(extract(epoch from (v_m.locked_until - now())) / 60) || ' دقيقة');
  end if;

  if extensions.crypt(coalesce(p_pin, ''), v_m.pin_hash) <> v_m.pin_hash then
    -- The counter is computed from the row being updated so concurrent attempts all count.
    update public.members
       set failed_logins = case when failed_logins + 1 >= 5 then 0 else failed_logins + 1 end,
           locked_until  = case when failed_logins + 1 >= 5
                                then now() + interval '15 minutes' end
     where phone = p_phone;
    if v_m.failed_logins + 1 >= 5 then
      return jsonb_build_object('error', 'محاولات كثيرة خاطئة، تم قفل الدخول 15 دقيقة');
    end if;
    return jsonb_build_object('error',
      'الكود السري غير صحيح (متبقي ' || (4 - v_m.failed_logins) || ' محاولات)');
  end if;

  update public.members set failed_logins = 0, locked_until = null where phone = p_phone;
  return public._account_payload(p_phone, public._new_session(p_phone));
end;
$$;

-- Legacy accounts without a PIN set theirs once from their device.
create or replace function public.claim_pin(p_phone text, p_pin text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
  if coalesce(p_pin, '') !~ '^[0-9]{4,6}$' then
    raise exception 'الكود السري لازم يكون من 4 إلى 6 أرقام';
  end if;
  update public.members
     set pin_hash = extensions.crypt(p_pin, extensions.gen_salt('bf', 8))
   where phone = p_phone and pin_hash is null;
  if not found then
    raise exception 'هذا الحساب محمي بكود سري بالفعل، ادخل به';
  end if;
  return public._account_payload(p_phone, public._new_session(p_phone));
end;
$$;

create or replace function public.change_pin(p_phone text, p_old text, p_new text)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
  perform public._require_me(p_phone);
  if coalesce(p_new, '') !~ '^[0-9]{4,6}$' then
    raise exception 'الكود السري لازم يكون من 4 إلى 6 أرقام';
  end if;
  update public.members
     set pin_hash = extensions.crypt(p_new, extensions.gen_salt('bf', 8))
   where phone = p_phone
     and extensions.crypt(coalesce(p_old, ''), pin_hash) = pin_hash;
  if not found then
    raise exception 'الكود الحالي غير صحيح';
  end if;
end;
$$;

create or replace function public.logout_session()
returns void
language sql
security definer
set search_path = public, extensions
as $$
  delete from public.member_sessions s
   where s.token_hash = encode(extensions.digest(
           coalesce(nullif(current_setting('request.headers', true), '')::json ->> 'x-fw-token', ''),
           'sha256'), 'hex');
$$;

-- Numbers already known to the admin (registered or sent before) earn no contact points.
create or replace function public.check_phones(p_phones text[])
returns text[]
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(array_agg(m.phone), '{}')
    from public.members m
   where m.phone = any (p_phones[1:2000]);
$$;

-- ---------------------------------------------------------------------
-- 7. Member RPCs: legacy `<name>__impl` + session-checking wrapper
-- ---------------------------------------------------------------------

create or replace function public.get_my_points__impl(p_phone text)
returns integer
language sql
stable
security definer
set search_path = public
as $$
  select m.points from public.members m where m.phone = p_phone;
$$;

-- Sends contacts to the admin: each number new to the community = points_per_contact
-- for the sender and becomes a member row with invited_by = "Name (phone)".
create or replace function public.add_members__impl(p_sender_phone text, p_contacts jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_sender public.members;
  v_item   jsonb;
  v_phone  text;
  v_name   text;
  v_rows   integer;
  v_added  integer := 0;
  v_known  text[]  := '{}';
  v_per    integer := greatest(0, public._setting_int('points_per_contact', 1));
  v_points integer;
begin
  select * into v_sender from public.members m where m.phone = p_sender_phone;
  if not found then
    raise exception 'المرسل غير مسجل';
  end if;
  if jsonb_typeof(p_contacts) <> 'array' or jsonb_array_length(p_contacts) > 500 then
    raise exception 'قائمة الأسماء غير صالحة أو أكبر من 500';
  end if;

  for v_item in select * from jsonb_array_elements(p_contacts) loop
    v_phone := v_item ->> 'phone';
    v_name  := left(coalesce(nullif(trim(v_item ->> 'name'), ''), 'عضو'), 80);
    continue when v_phone is null
               or v_phone !~ '^01[0125][0-9]{8}$'
               or v_phone = p_sender_phone;

    insert into public.contacts (owner_phone, phone, name)
    values (p_sender_phone, v_phone, v_name)
    on conflict do nothing;

    insert into public.members (name, phone, invited_by)
    values (v_name, v_phone, left(v_sender.name || ' (' || v_sender.phone || ')', 120))
    on conflict (phone) do nothing;
    get diagnostics v_rows = row_count;

    if v_rows > 0 then
      v_added := v_added + 1;
    else
      v_known := v_known || v_phone;
    end if;
  end loop;

  update public.members
     set points = points + v_added * v_per
   where phone = p_sender_phone
  returning points into v_points;

  if v_added > 0 then
    insert into public.admin_notifications (title, body)
    values ('قائمة أعضاء جديدة (+' || v_added || ')',
            'المرسل: ' || v_sender.name || ' (' || v_sender.phone || ') أضاف ' || v_added || ' عضو جديد.');
  end if;

  return jsonb_build_object('added', v_added, 'earned', v_added * v_per,
                            'points', v_points, 'known', to_jsonb(v_known));
end;
$$;

-- Legacy redemption (claims). Kept for old clients and history.
create or replace function public.claim_reward__impl(p_phone text, p_reward_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_member public.members;
  v_reward public.rewards;
begin
  select * into v_member from public.members m where m.phone = p_phone for update;
  if not found then
    raise exception 'العضو غير مسجل';
  end if;
  select * into v_reward from public.rewards r where r.id = p_reward_id;
  if not found then
    raise exception 'الجائزة غير موجودة';
  end if;
  if v_member.points < v_reward.points then
    raise exception 'رصيدك غير كافٍ';
  end if;

  update public.members set points = points - v_reward.points where id = v_member.id;

  insert into public.claims (member_name, member_phone, reward_id, reward_title, points)
  values (v_member.name, v_member.phone, v_reward.id, v_reward.title, v_reward.points);

  insert into public.admin_notifications (title, body)
  values ('طلب استبدال جديد',
          v_member.name || ' (' || v_member.phone || ') طلب: ' || v_reward.title
          || ' (' || v_reward.points || ' نقطة)');

  return jsonb_build_object('points', v_member.points - v_reward.points);
end;
$$;

create or replace function public.my_claims__impl(p_phone text)
returns table (id uuid, reward_title text, points integer, status text, created_at timestamptz)
language sql
stable
security definer
set search_path = public
as $$
  select c.id, c.reward_title, c.points, c.status, c.created_at
    from public.claims c
   where c.member_phone = p_phone
   order by c.created_at desc
   limit 50;
$$;

create or replace function public.get_my_points(p_phone text)
returns integer
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public._require_me(p_phone);
  return public.get_my_points__impl(p_phone);
end;
$$;

create or replace function public.add_members(p_sender_phone text, p_contacts jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public._require_me(p_sender_phone);
  return public.add_members__impl(p_sender_phone, p_contacts);
end;
$$;

create or replace function public.claim_reward(p_phone text, p_reward_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public._require_me(p_phone);
  return public.claim_reward__impl(p_phone, p_reward_id);
end;
$$;

create or replace function public.my_claims(p_phone text)
returns table (id uuid, reward_title text, points integer, status text, created_at timestamptz)
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public._require_me(p_phone);
  return query select * from public.my_claims__impl(p_phone);
end;
$$;

comment on function public.get_my_points(text)          is 'fw-auth-wrapper';
comment on function public.add_members(text, jsonb)     is 'fw-auth-wrapper';
comment on function public.claim_reward(text, uuid)     is 'fw-auth-wrapper';
comment on function public.my_claims(text)              is 'fw-auth-wrapper';

-- ---------------------------------------------------------------------
-- 8. Link tracking and member stats
-- ---------------------------------------------------------------------

-- Called when someone opens a member's link. Counted once per (sharer, ad, device);
-- points once per network per sharer per 24h, within the daily cap; never for own opens.
create or replace function public.track_open(p_ref_phone text, p_ad_id uuid, p_device text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_key    text    := coalesce(p_ad_id::text, '');
  v_ip     text    := public._ip_hash();
  v_points integer := public._setting_int('points_per_open', 1);
  v_cap    integer := public._setting_int('daily_points_cap', 20);
  v_id     bigint;
begin
  if p_ref_phone is null or coalesce(p_device, '') !~ '^[A-Za-z0-9-]{8,64}$' then
    return jsonb_build_object('counted', false);
  end if;
  if not exists (select 1 from public.members m where m.phone = p_ref_phone and m.pin_hash is not null) then
    return jsonb_build_object('counted', false);
  end if;
  if public._session_phone() is not distinct from p_ref_phone then
    return jsonb_build_object('counted', false, 'self', true);
  end if;
  if p_ad_id is not null and not exists (select 1 from public.ads a where a.id = p_ad_id) then
    v_key := '';
  end if;

  insert into public.ad_opens (ad_key, sharer_phone, device_id, ip_hash)
  values (v_key, p_ref_phone, p_device, v_ip)
  on conflict do nothing
  returning id into v_id;
  if v_id is null then
    return jsonb_build_object('counted', false);
  end if;

  if v_points > 0
     and not exists (select 1 from public.ad_opens o
                      where o.sharer_phone = p_ref_phone and o.ip_hash = v_ip
                        and o.awarded > 0 and o.created_at > now() - interval '24 hours')
     and public._points_today(p_ref_phone) + v_points <= v_cap then
    update public.ad_opens set awarded = v_points where id = v_id;
    update public.members set points = points + v_points where phone = p_ref_phone;
    return jsonb_build_object('counted', true, 'awarded', v_points);
  end if;
  return jsonb_build_object('counted', true, 'awarded', 0);
end;
$$;

create or replace function public.my_share_stats(p_phone text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  perform public._require_me(p_phone);
  return jsonb_build_object(
    'opens_total',   (select count(*) from public.ad_opens o where o.sharer_phone = p_phone),
    'opens_today',   (select count(*) from public.ad_opens o
                       where o.sharer_phone = p_phone and o.created_at > date_trunc('day', now())),
    'open_points',   (select coalesce(sum(o.awarded), 0) from public.ad_opens o where o.sharer_phone = p_phone),
    'signups',       (select count(*) from public.referral_signups r where r.inviter_phone = p_phone),
    'signup_points', (select coalesce(sum(r.awarded), 0) from public.referral_signups r
                       where r.inviter_phone = p_phone),
    'points_today',  public._points_today(p_phone),
    'daily_cap',     public._setting_int('daily_points_cap', 20),
    'contacts',      (select count(*) from public.contacts c where c.owner_phone = p_phone),
    'per_ad',        coalesce((select jsonb_object_agg(x.ad_key, x.c)
                                 from (select o.ad_key, count(*) as c
                                         from public.ad_opens o
                                        where o.sharer_phone = p_phone
                                        group by o.ad_key) x), '{}'::jsonb));
end;
$$;

create or replace function public.my_contacts_sent(p_phone text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public._require_me(p_phone);
  return jsonb_build_object(
    'sent',        (select count(*) from public.members m where m.invited_by like '%(' || p_phone || ')'),
    'per_contact', greatest(0, public._setting_int('points_per_contact', 1)));
end;
$$;

-- Numbers this member sent to the admin, or who signed up from their link.
create or replace function public.my_tree(p_phone text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public._require_me(p_phone);
  return coalesce((
    select jsonb_agg(
             jsonb_build_object('name', t.name, 'phone', t.phone,
                                'registered', t.pin_hash is not null,
                                'at', coalesce(t.registered_at, t.created_at))
             order by (t.pin_hash is not null) desc, coalesce(t.registered_at, t.created_at) desc)
      from (select m.*
              from public.members m
             where m.phone <> p_phone
               and (m.invited_by like '%(' || p_phone || ')'
                    or m.phone in (select r.new_phone from public.referral_signups r
                                    where r.inviter_phone = p_phone))
             limit 1000) t
  ), '[]'::jsonb);
end;
$$;

create or replace function public.update_my_profile(p_phone text, p_name text, p_governorate text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public._require_me(p_phone);
  if coalesce(trim(p_name), '') = '' then
    raise exception 'اكتب اسمك';
  end if;
  update public.members
     set name = left(trim(p_name), 80),
         governorate = left(trim(coalesce(p_governorate, '')), 40)
   where phone = p_phone;
  return jsonb_build_object('ok', true);
end;
$$;

-- Small data-URL thumbnail (moves to a storage bucket in a later phase, §7.5).
create or replace function public.set_my_avatar(p_phone text, p_avatar text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public._require_me(p_phone);
  if coalesce(p_avatar, '') <> ''
     and (p_avatar !~ '^data:image/(jpeg|png|webp);base64,' or char_length(p_avatar) > 60000) then
    raise exception 'الصورة كبيرة أو صيغتها غير مدعومة';
  end if;
  update public.members set avatar = coalesce(p_avatar, '') where phone = p_phone;
  return jsonb_build_object('ok', true);
end;
$$;

-- ---------------------------------------------------------------------
-- 9. Admin RPCs (members)
-- ---------------------------------------------------------------------

create or replace function public.admin_reset_pin(p_phone text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'لا تملك صلاحية تنفيذ هذه العملية';
  end if;
  update public.members
     set pin_hash = null, failed_logins = 0, locked_until = null
   where phone = p_phone;
  delete from public.member_sessions where phone = p_phone;
end;
$$;

create or replace function public.admin_share_stats()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'لا تملك صلاحية تنفيذ هذه العملية';
  end if;
  return jsonb_build_object(
    'opens_total',    (select count(*) from public.ad_opens),
    'opens_today',    (select count(*) from public.ad_opens o where o.created_at > date_trunc('day', now())),
    'signups_total',  (select count(*) from public.referral_signups),
    'contacts_total', (select count(distinct c.phone) from public.contacts c),
    'points_given',   (select coalesce(sum(o.awarded), 0) from public.ad_opens o)
                    + (select coalesce(sum(r.awarded), 0) from public.referral_signups r),
    'per_ad', coalesce((
        select jsonb_object_agg(x.ad_key, jsonb_build_object('opens', x.c, 'sharers', x.s))
          from (select o.ad_key, count(*) as c, count(distinct o.sharer_phone) as s
                  from public.ad_opens o
                 group by o.ad_key) x), '{}'::jsonb),
    'top_sharers', coalesce((
        select jsonb_agg(t)
          from (select m.name, o.sharer_phone as phone, count(*) as opens,
                       coalesce(sum(o.awarded), 0) as points
                  from public.ad_opens o
                  left join public.members m on m.phone = o.sharer_phone
                 group by m.name, o.sharer_phone
                 order by count(*) desc
                 limit 10) t), '[]'::jsonb));
end;
$$;

-- Registered members (have a PIN), paginated on the server.
create or replace function public.admin_registered(
  p_search text default '', p_gov text default '', p_offset integer default 0, p_limit integer default 50)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_q text := nullif(trim(coalesce(p_search, '')), '');
  v_g text := nullif(trim(coalesce(p_gov, '')), '');
begin
  if not public.is_admin() then
    raise exception 'لا تملك صلاحية تنفيذ هذه العملية';
  end if;
  return jsonb_build_object(
    'total', (select count(*)
                from public.members m
               where m.pin_hash is not null
                 and (v_q is null or m.name ilike '%' || v_q || '%' or m.phone like '%' || v_q || '%')
                 and (v_g is null or m.governorate = v_g)),
    'banned', (select count(*) from public.members m
                where m.pin_hash is not null and m.banned_until > now()),
    'rows', coalesce((
        select jsonb_agg(p.row order by p.reg desc nulls last)
          from (select m.registered_at as reg,
                       jsonb_build_object(
                         'name', m.name, 'phone', m.phone, 'avatar', m.avatar,
                         'governorate', m.governorate, 'registered_at', m.registered_at,
                         'points', m.points, 'invited_by', m.invited_by,
                         'banned_until', case when m.banned_until > now() then m.banned_until end,
                         'ban_reason', m.ban_reason) as row
                  from public.members m
                 where m.pin_hash is not null
                   and (v_q is null or m.name ilike '%' || v_q || '%' or m.phone like '%' || v_q || '%')
                   and (v_g is null or m.governorate = v_g)
                 order by m.registered_at desc nulls last
                offset greatest(0, p_offset)
                 limit least(greatest(1, p_limit), 200)) p), '[]'::jsonb));
end;
$$;

-- ---------------------------------------------------------------------
-- 10. Draws
--   open ─(entries ≥ min)→ counting (draw_at = now + 59m)
--   counting ─(now ≥ draw_at, or admin draw_now)→ drawn
--   drawn ─(after 3 days)→ a fresh open round is created on demand
--   open|counting ─(admin new_round)→ cancelled + refunds + fresh round
-- ---------------------------------------------------------------------

create or replace function public._draw_countdown()
returns interval
language sql
immutable
set search_path = public
as $$ select interval '59 minutes' $$;

create or replace function public._draw_results_for()
returns interval
language sql
immutable
set search_path = public
as $$ select interval '3 days' $$;

-- Current round of a reward; creates one if none exists or the last result expired.
create or replace function public._ensure_round(p_reward_id uuid)
returns public.draw_rounds
language plpgsql
security definer
set search_path = public
as $$
declare
  v_round  public.draw_rounds;
  v_reward public.rewards;
begin
  perform pg_advisory_xact_lock(hashtext('fw-draw-' || p_reward_id::text));

  select * into v_round
    from public.draw_rounds r
   where r.reward_id = p_reward_id and r.status <> 'cancelled'
   order by r.created_at desc
   limit 1;
  if found and not (v_round.status = 'drawn'
                    and v_round.drawn_at < now() - public._draw_results_for()) then
    return v_round;
  end if;

  select * into v_reward from public.rewards w where w.id = p_reward_id;
  if not found then
    return null;
  end if;

  insert into public.draw_rounds (reward_id, reward_title, points, deduct_points,
                                  min_participants, winners_count, sponsor_name)
  values (v_reward.id, v_reward.title, v_reward.points, v_reward.deduct_points,
          v_reward.min_participants, v_reward.winners_count, v_reward.sponsor_name)
  returning * into v_round;
  return v_round;
end;
$$;

-- Picks winners server-side, at most once per round. One prize code = shared by all winners,
-- otherwise winner N gets line N.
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
         coalesce(case when array_length(v_codes, 1) = 1 then v_codes[1] else v_codes[w.rk] end, ''),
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

-- Public view of a round: wheel shows up to 24 first-two-word names (winners first),
-- winners carry a masked phone; `k` is a stable per-round key for the wheel animation.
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

-- All rewards with their current round. Runs any draw whose time has come.
create or replace function public.draws_overview()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_me     text  := public._session_phone();
  v_reward record;
  v_round  public.draw_rounds;
  v_items  jsonb := '[]'::jsonb;
begin
  for v_reward in select w.id from public.rewards w order by w.sort_order, w.created_at loop
    v_round := public._ensure_round(v_reward.id);
    if v_round.status = 'counting' and v_round.draw_at <= now() then
      perform public._run_draw(v_round.id);
      select * into v_round from public.draw_rounds r where r.id = v_round.id;
    end if;
    v_items := v_items || jsonb_build_array(public._draw_item(v_round, v_me));
  end loop;
  return jsonb_build_object(
    'now', now(),
    'items', v_items,
    'points', (select m.points from public.members m where m.phone = v_me));
end;
$$;

create or replace function public.draw_join(p_phone text, p_reward_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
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
$$;

-- Prize code/link: winner only.
create or replace function public.my_prize(p_round_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_me     text := public._session_phone();
  v_winner public.draw_winners;
  v_round  public.draw_rounds;
begin
  if v_me is null then
    raise exception 'انتهت الجلسة، سجّل الدخول مرة أخرى' using errcode = '28000';
  end if;
  perform public._require_me(v_me);

  select * into v_winner from public.draw_winners w where w.round_id = p_round_id and w.phone = v_me;
  if not found then
    raise exception 'الجايزة دي للفايز بس';
  end if;
  select * into v_round from public.draw_rounds r where r.id = p_round_id;

  update public.draw_winners
     set claimed_at = coalesce(claimed_at, now())
   where round_id = p_round_id and phone = v_me;

  return jsonb_build_object(
    'title', v_round.reward_title, 'sponsor', v_round.sponsor_name, 'rank', v_winner.rank,
    'name', v_winner.name, 'phone', v_winner.phone, 'code', v_winner.prize_code,
    'link', v_winner.prize_link, 'drawn_at', v_round.drawn_at, 'round_id', v_round.id);
end;
$$;

create or replace function public.my_draws(p_phone text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public._require_me(p_phone);
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'round_id', r.id, 'title', r.reward_title, 'status', r.status,
             'joined_at', e.joined_at, 'drawn_at', r.drawn_at, 'points_paid', e.points_paid,
             'won', exists (select 1 from public.draw_winners w
                             where w.round_id = r.id and w.phone = p_phone))
           order by e.joined_at desc)
      from (select * from public.draw_entries de
             where de.phone = p_phone
             order by de.joined_at desc
             limit 30) e
      join public.draw_rounds r on r.id = e.round_id
  ), '[]'::jsonb);
end;
$$;

-- Editing a reward updates its open round (and may start the countdown);
-- a counting round only takes the cosmetic fields.
create or replace function public._rewards_sync_round()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_round public.draw_rounds;
begin
  for v_round in
    select * from public.draw_rounds r where r.reward_id = new.id and r.status = 'open'
  loop
    update public.draw_rounds
       set reward_title = new.title, points = new.points, deduct_points = new.deduct_points,
           min_participants = new.min_participants, winners_count = new.winners_count,
           sponsor_name = new.sponsor_name
     where id = v_round.id;
    if (select count(*) from public.draw_entries e where e.round_id = v_round.id) >= new.min_participants then
      update public.draw_rounds
         set status = 'counting', draw_at = now() + public._draw_countdown()
       where id = v_round.id;
    end if;
  end loop;

  update public.draw_rounds
     set reward_title = new.title, sponsor_name = new.sponsor_name, winners_count = new.winners_count
   where reward_id = new.id and status = 'counting';
  return new;
end;
$$;

drop trigger if exists rewards_sync_round on public.rewards;
create trigger rewards_sync_round
  after update on public.rewards
  for each row execute function public._rewards_sync_round();

create or replace function public.admin_draws()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_reward record;
  v_round  public.draw_rounds;
  v_items  jsonb := '[]'::jsonb;
begin
  if not public.is_admin() then
    raise exception 'لا تملك صلاحية تنفيذ هذه العملية';
  end if;

  for v_reward in select w.id from public.rewards w order by w.sort_order, w.created_at loop
    v_round := public._ensure_round(v_reward.id);
    if v_round.status = 'counting' and v_round.draw_at <= now() then
      perform public._run_draw(v_round.id);
      select * into v_round from public.draw_rounds r where r.id = v_round.id;
    end if;

    v_items := v_items || jsonb_build_array(public._draw_item(v_round, null) || jsonb_build_object(
      'winners_full', coalesce((
          select jsonb_agg(jsonb_build_object('rank', w.rank, 'name', w.name, 'phone', w.phone,
                                              'code', w.prize_code, 'claimed', w.claimed_at is not null)
                           order by w.rank)
            from public.draw_winners w where w.round_id = v_round.id), '[]'::jsonb),
      'entries', coalesce((
          select jsonb_agg(jsonb_build_object('name', e.name, 'phone', e.phone, 'at', e.joined_at)
                           order by e.joined_at)
            from public.draw_entries e where e.round_id = v_round.id), '[]'::jsonb),
      'codes', coalesce((select s.prize_codes from public.reward_secrets s where s.reward_id = v_reward.id), ''),
      'link',  coalesce((select s.prize_link  from public.reward_secrets s where s.reward_id = v_reward.id), '')));
  end loop;

  return jsonb_build_object('now', now(), 'items', v_items);
end;
$$;

-- draw_now: draw immediately. new_round: cancel (refunding entries if not drawn yet)
-- or expire the shown result, then start a fresh round.
create or replace function public.admin_draw_action(p_reward_id uuid, p_action text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_round public.draw_rounds;
begin
  if not public.is_admin() then
    raise exception 'لا تملك صلاحية تنفيذ هذه العملية';
  end if;
  v_round := public._ensure_round(p_reward_id);
  if v_round.id is null then
    raise exception 'الجايزة غير موجودة';
  end if;
  select * into v_round from public.draw_rounds r where r.id = v_round.id for update;

  if p_action = 'draw_now' then
    if v_round.status not in ('open', 'counting') then
      raise exception 'الجولة دي اتسحبت خلاص';
    end if;
    if not exists (select 1 from public.draw_entries e where e.round_id = v_round.id) then
      raise exception 'مفيش مشتركين لسه';
    end if;
    update public.draw_rounds set status = 'counting', draw_at = now() where id = v_round.id;
    perform public._run_draw(v_round.id);

  elsif p_action = 'new_round' then
    if v_round.status in ('open', 'counting') then
      update public.members m
         set points = m.points + e.points_paid
        from public.draw_entries e
       where e.round_id = v_round.id and e.phone = m.phone and e.points_paid > 0;
      update public.draw_rounds set status = 'cancelled' where id = v_round.id;
    elsif v_round.status = 'drawn' then
      update public.draw_rounds
         set drawn_at = least(drawn_at, now() - public._draw_results_for() - interval '1 second')
       where id = v_round.id;
    end if;
    perform public._ensure_round(p_reward_id);

  else
    raise exception 'إجراء غير معروف';
  end if;

  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.admin_member_action(
  p_phone text, p_action text, p_days integer default 0, p_reason text default '')
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'لا تملك صلاحية تنفيذ هذه العملية';
  end if;
  if not exists (select 1 from public.members m where m.phone = p_phone) then
    raise exception 'العضو غير موجود';
  end if;

  case p_action
    when 'ban' then
      if coalesce(p_days, 0) < 1 or p_days > 3650 then
        raise exception 'مدة الإيقاف غير صحيحة';
      end if;
      update public.members
         set banned_until = now() + make_interval(days => p_days),
             ban_reason = left(trim(coalesce(p_reason, '')), 120)
       where phone = p_phone;
      delete from public.member_sessions where phone = p_phone;
    when 'unban' then
      update public.members set banned_until = null, ban_reason = '' where phone = p_phone;
    when 'logout' then
      delete from public.member_sessions where phone = p_phone;
    when 'reset_pin' then
      update public.members
         set pin_hash = null, failed_logins = 0, locked_until = null
       where phone = p_phone;
      delete from public.member_sessions where phone = p_phone;
    when 'delete' then
      delete from public.member_sessions  where phone = p_phone;
      delete from public.contacts         where owner_phone = p_phone;
      delete from public.ad_opens         where sharer_phone = p_phone;
      delete from public.referral_signups where new_phone = p_phone or inviter_phone = p_phone;
      delete from public.draw_entries
       where phone = p_phone
         and round_id in (select r.id from public.draw_rounds r where r.status in ('open', 'counting'));
      delete from public.claims           where member_phone = p_phone;
      delete from public.members          where phone = p_phone;
    else
      raise exception 'إجراء غير معروف';
  end case;

  return jsonb_build_object('ok', true);
end;
$$;

-- ---------------------------------------------------------------------
-- 11. Function privileges
--     Default to nothing, then grant exactly what clients call.
-- ---------------------------------------------------------------------

revoke execute on all functions in schema public from public, anon, authenticated;

-- Anyone (visitors, members, admins). is_admin() is also used inside RLS policies.
grant execute on function
  public.is_admin(),
  public.account_status(text),
  public.register_account(text, text, text, text, text),
  public.login_account(text, text),
  public.claim_pin(text, text),
  public.check_phones(text[]),
  public.track_open(text, uuid, text),
  public.draws_overview(),
  public._require_me(text)
to anon, authenticated;

-- Member RPCs (each checks the x-fw-token session itself).
grant execute on function
  public.get_my_points(text),
  public.add_members(text, jsonb),
  public.claim_reward(text, uuid),
  public.my_claims(text),
  public.my_share_stats(text),
  public.my_contacts_sent(text),
  public.my_tree(text),
  public.update_my_profile(text, text, text),
  public.set_my_avatar(text, text),
  public.change_pin(text, text, text),
  public.logout_session(),
  public.draw_join(text, uuid),
  public.my_draws(text),
  public.my_prize(uuid)
to anon, authenticated;

-- Admin RPCs (Supabase Auth users; each checks is_admin()).
grant execute on function
  public.admin_reset_pin(text),
  public.admin_share_stats(),
  public.admin_registered(text, text, integer, integer),
  public.admin_member_action(text, text, integer, text),
  public.admin_draws(),
  public.admin_draw_action(uuid, text)
to authenticated;

-- ---------------------------------------------------------------------
-- 12. Storage: public `ads` bucket, admins upload/replace/delete
-- ---------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('ads', 'ads', true, 52428800,
        array['image/jpeg', 'image/png', 'image/webp', 'image/gif',
              'video/mp4', 'video/webm', 'video/quicktime', 'video/x-matroska', 'video/ogg', 'video/3gpp'])
on conflict (id) do update
  set public             = excluded.public,
      file_size_limit    = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "ads files: public read" on storage.objects;
create policy "ads files: public read" on storage.objects
  for select using (bucket_id = 'ads');

drop policy if exists "ads files: admin insert" on storage.objects;
create policy "ads files: admin insert" on storage.objects
  for insert to authenticated with check (bucket_id = 'ads' and public.is_admin());

drop policy if exists "ads files: admin update" on storage.objects;
create policy "ads files: admin update" on storage.objects
  for update to authenticated using (bucket_id = 'ads' and public.is_admin());

drop policy if exists "ads files: admin delete" on storage.objects;
create policy "ads files: admin delete" on storage.objects
  for delete to authenticated using (bucket_id = 'ads' and public.is_admin());

-- ---------------------------------------------------------------------
-- 13. Default settings (HANDOFF §4) and starter rewards
-- ---------------------------------------------------------------------

insert into public.settings (key, value) values
  ('admin_phone',        '"447440454592"'::jsonb),
  ('public_url',         '""'::jsonb),
  ('points_per_contact', '1'::jsonb),
  ('points_per_open',    '1'::jsonb),
  ('points_per_signup',  '5'::jsonb),
  ('daily_points_cap',   '20'::jsonb)
on conflict (key) do nothing;

insert into public.rewards (title, description, points, sort_order)
select v.title, v.description, v.points, v.sort_order
  from (values
    ('قسيمة خصم 100 جنيه',   'خصم فوري على عروض مجتمع فيد واستفيد',      5,  1),
    ('باقة عروض VIP شهرية',  'أولوية الحصول على أقوى الخصومات الحصرية', 10, 2),
    ('هدية خاصة من الإدارة', 'هدية مجانية تصلك عند جمع 20 نقطة',        20, 3)
  ) as v (title, description, points, sort_order)
 where not exists (select 1 from public.rewards);

-- To make an account an admin (manual, once): create the user in Authentication, then
--   insert into public.admins (user_id) select id from auth.users where email = '<email>';

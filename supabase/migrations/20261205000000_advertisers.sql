-- =====================================================================
-- Advertisers and reward creators (owner's request, 2026-12). Idempotent.
--
--   * Admin grants a registered member «معلن» (publish ads) and/or «إنشاء جوايز».
--   * Advertisers upload with one-time tickets (no admin account, no secret keys) and
--     submit ads that need an end date; reward creators submit rewards.
--   * With «member_content_needs_approval» on (default), both wait for the admin;
--     the member is notified when approved or rejected.
--   * Live, public counters: community numbers (visits now count every app open) and
--     per-ad views (every time an ad stays on screen for 2 s).
--   * ads_feed(): live ads with the advertiser's name, photo and governorate.
--
-- No existing RPC changes name, arguments or behaviour (HANDOFF §0 rule 6), except
-- community_stats(), added in this rebuild, whose «visitors» now come from the
-- cumulative visit counter.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Columns and tables
-- ---------------------------------------------------------------------

alter table public.members add column if not exists can_advertise      boolean not null default false;
alter table public.members add column if not exists can_create_rewards boolean not null default false;

-- Ads by an advertiser carry their phone; admin ads have none.
alter table public.ads add column if not exists owner_phone text;
alter table public.ads add column if not exists review_note text not null default '';
create index if not exists ads_owner_idx on public.ads (owner_phone) where owner_phone is not null;

alter table public.rewards add column if not exists owner_phone text;

-- Rewards proposed by members, until the admin approves them (then a real reward exists).
create table if not exists public.reward_requests (
  id                uuid        primary key default gen_random_uuid(),
  owner_phone       text        not null,
  title             text        not null,
  description       text        not null default '',
  points            integer     not null,
  min_participants  integer     not null default 10,
  winners_count     integer     not null default 1,
  countdown_minutes integer     not null default 59,
  deduct_points     boolean     not null default true,
  sponsor_name      text        not null default '',
  prize_codes       text        not null default '',
  prize_link        text        not null default '',
  status            text        not null default 'pending',
  review_note       text        not null default '',
  reward_id         uuid        references public.rewards (id) on delete set null,
  created_at        timestamptz not null default now(),
  reviewed_at       timestamptz,
  constraint reward_requests_status_check check (status in ('pending', 'approved', 'rejected')),
  constraint reward_requests_limits check (
    points > 0 and min_participants between 1 and 100000 and winners_count between 1 and 100
    and countdown_minutes between 1 and 1439 and char_length(title) between 1 and 120)
);
create index if not exists reward_requests_owner_idx on public.reward_requests (owner_phone, created_at desc);

-- One-time upload permissions for advertisers' files in the public `ads` bucket.
create table if not exists public.ad_upload_tickets (
  path       text        primary key,
  phone      text        not null,
  created_at timestamptz not null default now()
);
create index if not exists ad_upload_tickets_phone_idx on public.ad_upload_tickets (phone, created_at desc);

-- Public counters (read by everyone, live through Realtime).
create table if not exists public.community_counters (
  id         smallint    primary key default 1,
  members    bigint      not null default 0,
  registered bigint      not null default 0,
  visits     bigint      not null default 0,
  updated_at timestamptz not null default now(),
  constraint community_counters_single_row check (id = 1)
);

create table if not exists public.ad_stats (
  ad_id      uuid        primary key references public.ads (id) on delete cascade,
  views      bigint      not null default 0,
  updated_at timestamptz not null default now()
);

alter table public.reward_requests    enable row level security;
alter table public.ad_upload_tickets  enable row level security;
alter table public.community_counters enable row level security;
alter table public.ad_stats           enable row level security;

drop policy if exists "reward_requests: admin all" on public.reward_requests;
create policy "reward_requests: admin all" on public.reward_requests
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists "ad_upload_tickets: admin all" on public.ad_upload_tickets;
create policy "ad_upload_tickets: admin all" on public.ad_upload_tickets
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists "community_counters: public read" on public.community_counters;
create policy "community_counters: public read" on public.community_counters
  for select to anon, authenticated using (true);
drop policy if exists "ad_stats: public read" on public.ad_stats;
create policy "ad_stats: public read" on public.ad_stats
  for select to anon, authenticated using (true);

insert into public.settings (key, value)
values ('member_content_needs_approval', 'true'::jsonb)
on conflict (key) do nothing;

-- ---------------------------------------------------------------------
-- 2. Community counters: members / registered kept by triggers, visits by record_visit()
-- ---------------------------------------------------------------------

-- Seeded once from today's data; visits start from the distinct link visitors counted so far.
insert into public.community_counters (id, members, registered, visits)
select 1,
       (select count(*) from public.members),
       (select count(*) from public.members m where m.pin_hash is not null),
       (select count(distinct o.device_id) from public.ad_opens o)
on conflict (id) do nothing;

create or replace function public._members_count()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  d_members    integer := 0;
  d_registered integer := 0;
begin
  if tg_op = 'INSERT' then
    d_members := 1;
    d_registered := (new.pin_hash is not null)::int;
  elsif tg_op = 'DELETE' then
    d_members := -1;
    d_registered := -(old.pin_hash is not null)::int;
  else
    d_registered := (new.pin_hash is not null)::int - (old.pin_hash is not null)::int;
  end if;
  if d_members <> 0 or d_registered <> 0 then
    update public.community_counters
       set members = members + d_members, registered = registered + d_registered, updated_at = now()
     where id = 1;
  end if;
  return null;
end;
$$;

drop trigger if exists members_count on public.members;
create trigger members_count
  after insert or delete or update of pin_hash on public.members
  for each row execute function public._members_count();

-- Every app open (refresh included) adds one visit.
create or replace function public.record_visit()
returns void
language sql
security definer
set search_path = public
as $$
  update public.community_counters set visits = visits + 1, updated_at = now() where id = 1;
$$;

create or replace function public.community_stats()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object('members', c.members, 'registered', c.registered, 'visitors', c.visits)
    from public.community_counters c
   where c.id = 1;
$$;

-- ---------------------------------------------------------------------
-- 3. Ad views: every time an ad stays on screen for 2 s (counted by the app)
-- ---------------------------------------------------------------------

create or replace function public.record_ad_view(p_ad_id uuid)
returns void
language sql
security definer
set search_path = public
as $$
  insert into public.ad_stats (ad_id, views)
  select a.id, 1 from public.ads a
   where a.id = p_ad_id and a.status = 'published' and (a.expires_at is null or a.expires_at > now())
  on conflict (ad_id) do update set views = public.ad_stats.views + 1, updated_at = now();
$$;

-- ---------------------------------------------------------------------
-- 4. Live ads with their advertiser
-- ---------------------------------------------------------------------

create or replace function public.ads_feed()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', a.id, 'url', a.url, 'link', a.link, 'media_type', a.media_type,
           'title', a.title, 'description', a.description, 'expires_at', a.expires_at,
           'advertiser', case when m.phone is null then null else jsonb_build_object(
             'name', m.name, 'avatar', m.avatar, 'governorate', m.governorate) end)
         order by a.sort_order, a.created_at desc), '[]'::jsonb)
    from public.ads a
    left join public.members m on m.phone = a.owner_phone
   where a.status = 'published' and (a.expires_at is null or a.expires_at > now());
$$;

-- ---------------------------------------------------------------------
-- 5. Roles
-- ---------------------------------------------------------------------

create or replace function public._needs_approval()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((select (s.value #>> '{}')::boolean from public.settings s
                    where s.key = 'member_content_needs_approval'
                      and (s.value #>> '{}') in ('true', 'false')), true);
$$;

create or replace function public.my_roles(p_phone text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  perform public._require_me(p_phone);
  return (select jsonb_build_object('advertiser', m.can_advertise, 'rewards', m.can_create_rewards,
                                    'needs_approval', public._needs_approval())
            from public.members m where m.phone = p_phone);
end;
$$;

create or replace function public.admin_set_member_roles(p_phone text, p_advertise boolean, p_rewards boolean)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'لا تملك صلاحية تنفيذ هذه العملية';
  end if;
  update public.members
     set can_advertise = coalesce(p_advertise, can_advertise),
         can_create_rewards = coalesce(p_rewards, can_create_rewards)
   where phone = p_phone and pin_hash is not null;
  if not found then
    raise exception 'العضو غير موجود';
  end if;
  return (select jsonb_build_object('advertiser', m.can_advertise, 'rewards', m.can_create_rewards)
            from public.members m where m.phone = p_phone);
end;
$$;

-- ---------------------------------------------------------------------
-- 6. Advertisers: upload tickets and ads
-- ---------------------------------------------------------------------

create or replace function public._require_advertiser(p_phone text)
returns void
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  perform public._require_me(p_phone);
  if not exists (select 1 from public.members m where m.phone = p_phone and m.can_advertise) then
    raise exception 'ماعندكش صلاحية نشر إعلانات، كلّم الإدارة';
  end if;
end;
$$;

-- A path the advertiser may upload one file to, valid for an hour (30 a day at most).
create or replace function public.request_ad_upload(p_phone text, p_ext text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ext  text := lower(coalesce(p_ext, ''));
  v_path text;
begin
  perform public._require_advertiser(p_phone);
  if v_ext not in ('jpg', 'jpeg', 'png', 'webp', 'gif', 'mp4', 'm4v', 'webm', 'mov', 'mkv', 'ogv', '3gp') then
    raise exception 'نوع الملف غير مدعوم';
  end if;
  if (select count(*) from public.ad_upload_tickets t
       where t.phone = p_phone and t.created_at > now() - interval '1 day') >= 30 then
    raise exception 'وصلت للحد اليومي لرفع الملفات، جرّب بكرة';
  end if;
  v_path := 'members/' || gen_random_uuid() || '.' || v_ext;
  insert into public.ad_upload_tickets (path, phone) values (v_path, p_phone);
  delete from public.ad_upload_tickets where created_at < now() - interval '2 days';
  return v_path;
end;
$$;

-- Used by the storage policy below: the object name must match a fresh ticket.
create or replace function public._upload_ticket_ok(p_name text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.ad_upload_tickets t
                  where t.path = p_name and t.created_at > now() - interval '1 hour');
$$;

drop policy if exists "ads files: advertiser insert" on storage.objects;
create policy "ads files: advertiser insert" on storage.objects
  for insert to anon, authenticated
  with check (bucket_id = 'ads' and split_part(name, '/', 1) = 'members'
              and public._upload_ticket_ok(name));

-- Create (p_id null) or edit an ad. The end date is required for advertisers.
create or replace function public.advertiser_save_ad(
  p_phone text, p_id uuid, p_url text, p_media_type text, p_title text, p_description text,
  p_link text, p_expires_at timestamptz)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_status text := case when public._needs_approval() then 'pending' else 'published' end;
  v_url    text := trim(coalesce(p_url, ''));
  v_link   text := left(trim(coalesce(p_link, '')), 500);
  v_media  text := coalesce(p_media_type, '');
  v_id     uuid;
  v_name   text;
begin
  perform public._require_advertiser(p_phone);
  if coalesce(trim(p_title), '') = '' then
    raise exception 'اكتب عنوان للإعلان';
  end if;
  if p_expires_at is null or p_expires_at <= now() then
    raise exception 'اختار تاريخ انتهاء الإعلان';
  end if;
  if p_expires_at > now() + interval '365 days' then
    raise exception 'أقصى مدة للإعلان سنة';
  end if;
  if v_media not in ('', 'image', 'video') then
    raise exception 'نوع الإعلان غير معروف';
  end if;
  -- Either a file this advertiser uploaded with a ticket, or a YouTube link.
  if not (
       exists (select 1 from public.ad_upload_tickets t
                where t.phone = p_phone and v_url like '%/storage/v1/object/public/ads/' || t.path)
       or v_url ~* '^https://(www\.|m\.)?(youtube\.com|youtu\.be)/'
       or (p_id is not null and exists (select 1 from public.ads a
                                         where a.id = p_id and a.owner_phone = p_phone and a.url = v_url))) then
    raise exception 'ارفع صورة أو فيديو، أو حط رابط يوتيوب';
  end if;
  if v_link <> '' and v_link !~* '^https?://' then
    raise exception 'الرابط لازم يبدأ بـ https://';
  end if;

  if p_id is null then
    insert into public.ads (url, link, media_type, title, description, expires_at, status, owner_phone, sort_order)
    values (v_url, v_link, v_media, left(trim(p_title), 120), left(trim(coalesce(p_description, '')), 2000),
            p_expires_at, v_status, p_phone,
            coalesce((select max(a.sort_order) + 1 from public.ads a), 0))
    returning id into v_id;
  else
    update public.ads
       set url = v_url, link = v_link, media_type = v_media, title = left(trim(p_title), 120),
           description = left(trim(coalesce(p_description, '')), 2000), expires_at = p_expires_at,
           status = v_status, review_note = ''
     where id = p_id and owner_phone = p_phone
    returning id into v_id;
    if v_id is null then
      raise exception 'الإعلان ده مش بتاعك';
    end if;
  end if;

  select m.name into v_name from public.members m where m.phone = p_phone;
  insert into public.admin_notifications (title, body)
  values (case when v_status = 'pending' then 'إعلان مستني موافقتك' else 'إعلان جديد من معلن' end,
          v_name || ' (' || p_phone || '): ' || left(trim(p_title), 120));
  return jsonb_build_object('id', v_id, 'status', v_status);
end;
$$;

create or replace function public.advertiser_delete_ad(p_phone text, p_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public._require_me(p_phone);
  delete from public.ads where id = p_id and owner_phone = p_phone;
  if not found then
    raise exception 'الإعلان ده مش بتاعك';
  end if;
end;
$$;

-- The advertiser's ads with their numbers.
create or replace function public.my_ads(p_phone text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  perform public._require_me(p_phone);
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', a.id, 'url', a.url, 'link', a.link, 'media_type', a.media_type, 'title', a.title,
             'description', a.description, 'expires_at', a.expires_at, 'status', a.status,
             'review_note', a.review_note, 'created_at', a.created_at,
             'views', coalesce(s.views, 0),
             'opens', (select count(*) from public.ad_opens o where o.ad_key = a.id::text))
           order by a.created_at desc)
      from public.ads a
      left join public.ad_stats s on s.ad_id = a.id
     where a.owner_phone = p_phone), '[]'::jsonb);
end;
$$;

-- Tell the advertiser when the admin decides.
create or replace function public._notify_ad_review()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.owner_phone is null or new.status is not distinct from old.status then
    return new;
  end if;
  if new.status = 'published' and old.status = 'pending' then
    perform public._notify(new.owner_phone, 'system', 'اتنشر إعلانك ✓',
      'الإدارة وافقت على «' || new.title || '» وبقى ظاهر للكل.', jsonb_build_object('route', '/'));
  elsif new.status = 'rejected' then
    perform public._notify(new.owner_phone, 'system', 'إعلانك اترفض',
      '«' || new.title || '»' || coalesce(': ' || nullif(new.review_note, ''), '') || '. تقدر تعدّله وتبعته تاني.',
      jsonb_build_object('route', '/tree'));
  end if;
  return new;
end;
$$;

drop trigger if exists ads_notify_review on public.ads;
create trigger ads_notify_review
  after update of status on public.ads
  for each row execute function public._notify_ad_review();

-- ---------------------------------------------------------------------
-- 7. Reward creators
-- ---------------------------------------------------------------------

create or replace function public._approve_reward_request(p_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_req    public.reward_requests;
  v_reward uuid;
  v_name   text;
begin
  select * into v_req from public.reward_requests r where r.id = p_id for update;
  if not found or v_req.status = 'approved' then
    return v_req.reward_id;
  end if;
  select m.name into v_name from public.members m where m.phone = v_req.owner_phone;
  insert into public.rewards (title, description, points, sort_order, min_participants, winners_count,
                              sponsor_name, deduct_points, countdown_minutes, owner_phone)
  values (v_req.title, v_req.description, v_req.points,
          coalesce((select max(w.sort_order) + 1 from public.rewards w), 0),
          v_req.min_participants, v_req.winners_count,
          coalesce(nullif(v_req.sponsor_name, ''), v_name, ''), v_req.deduct_points,
          v_req.countdown_minutes, v_req.owner_phone)
  returning id into v_reward;
  insert into public.reward_secrets (reward_id, prize_codes, prize_link)
  values (v_reward, v_req.prize_codes, v_req.prize_link);
  update public.reward_requests
     set status = 'approved', reward_id = v_reward, reviewed_at = now(), review_note = ''
   where id = p_id;
  return v_reward;
end;
$$;

create or replace function public.member_submit_reward(
  p_phone text, p_title text, p_description text, p_points integer, p_min integer,
  p_winners integer, p_countdown integer, p_deduct boolean, p_codes text, p_link text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id   uuid;
  v_name text;
begin
  perform public._require_me(p_phone);
  if not exists (select 1 from public.members m where m.phone = p_phone and m.can_create_rewards) then
    raise exception 'ماعندكش صلاحية إنشاء جوايز، كلّم الإدارة';
  end if;
  if coalesce(trim(p_title), '') = '' then
    raise exception 'اكتب اسم الجايزة';
  end if;
  if coalesce(p_points, 0) < 1 or coalesce(p_min, 0) not between 1 and 100000
     or coalesce(p_winners, 0) not between 1 and 100 or coalesce(p_countdown, 0) not between 1 and 1439 then
    raise exception 'راجع أرقام الجايزة';
  end if;
  if coalesce(trim(p_link), '') <> '' and trim(p_link) !~* '^https?://' then
    raise exception 'الرابط لازم يبدأ بـ https://';
  end if;
  insert into public.reward_requests (owner_phone, title, description, points, min_participants, winners_count,
                                      countdown_minutes, deduct_points, prize_codes, prize_link)
  values (p_phone, left(trim(p_title), 120), left(trim(coalesce(p_description, '')), 2000), p_points, p_min,
          p_winners, p_countdown, coalesce(p_deduct, true), left(coalesce(p_codes, ''), 20000),
          left(trim(coalesce(p_link, '')), 500))
  returning id into v_id;

  select m.name into v_name from public.members m where m.phone = p_phone;
  if public._needs_approval() then
    insert into public.admin_notifications (title, body)
    values ('جايزة مستنية موافقتك', v_name || ' (' || p_phone || '): ' || left(trim(p_title), 120));
    return jsonb_build_object('id', v_id, 'status', 'pending');
  end if;
  perform public._approve_reward_request(v_id);
  insert into public.admin_notifications (title, body)
  values ('جايزة جديدة من عضو', v_name || ' (' || p_phone || '): ' || left(trim(p_title), 120));
  return jsonb_build_object('id', v_id, 'status', 'approved');
end;
$$;

create or replace function public.my_reward_requests(p_phone text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  perform public._require_me(p_phone);
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', r.id, 'title', r.title, 'points', r.points, 'status', r.status,
             'review_note', r.review_note, 'created_at', r.created_at, 'reward_id', r.reward_id)
           order by r.created_at desc)
      from public.reward_requests r where r.owner_phone = p_phone), '[]'::jsonb);
end;
$$;

create or replace function public.admin_review_reward_request(p_id uuid, p_approve boolean, p_note text default '')
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_req public.reward_requests;
begin
  if not public.is_admin() then
    raise exception 'لا تملك صلاحية تنفيذ هذه العملية';
  end if;
  select * into v_req from public.reward_requests r where r.id = p_id;
  if not found then
    raise exception 'الطلب غير موجود';
  end if;
  if p_approve then
    perform public._approve_reward_request(p_id);
    perform public._notify(v_req.owner_phone, 'system', 'جايزتك اتنشرت ✓',
      'الإدارة وافقت على «' || v_req.title || '» وبقت في الجوايز.', jsonb_build_object('route', '/rewards'));
  else
    update public.reward_requests
       set status = 'rejected', review_note = left(trim(coalesce(p_note, '')), 300), reviewed_at = now()
     where id = p_id;
    perform public._notify(v_req.owner_phone, 'system', 'جايزتك اترفضت',
      '«' || v_req.title || '»' || coalesce(': ' || nullif(trim(p_note), ''), '') || '.',
      jsonb_build_object('route', '/tree'));
  end if;
  return jsonb_build_object('ok', true);
end;
$$;

-- ---------------------------------------------------------------------
-- 8. Realtime: public tables everyone watches
-- ---------------------------------------------------------------------

do $$
declare
  t text;
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    return;
  end if;
  foreach t in array array['ads', 'rewards', 'community_counters', 'ad_stats'] loop
    if not exists (select 1 from pg_publication_tables
                    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- 9. Privileges
-- ---------------------------------------------------------------------

revoke execute on function
  public._members_count(),
  public._needs_approval(),
  public._require_advertiser(text),
  public._notify_ad_review(),
  public._approve_reward_request(uuid),
  public.record_visit(),
  public.record_ad_view(uuid),
  public.ads_feed(),
  public.my_roles(text),
  public.admin_set_member_roles(text, boolean, boolean),
  public.request_ad_upload(text, text),
  public.advertiser_save_ad(text, uuid, text, text, text, text, text, timestamptz),
  public.advertiser_delete_ad(text, uuid),
  public.my_ads(text),
  public.member_submit_reward(text, text, text, integer, integer, integer, integer, boolean, text, text),
  public.my_reward_requests(text),
  public.admin_review_reward_request(uuid, boolean, text)
from public, anon, authenticated;

-- The storage policy runs as the uploader (anon), so it may call the ticket check.
revoke execute on function public._upload_ticket_ok(text) from public;
grant execute on function public._upload_ticket_ok(text) to anon, authenticated;

grant execute on function
  public.record_visit(),
  public.record_ad_view(uuid),
  public.ads_feed(),
  public.my_roles(text),
  public.request_ad_upload(text, text),
  public.advertiser_save_ad(text, uuid, text, text, text, text, text, timestamptz),
  public.advertiser_delete_ad(text, uuid),
  public.my_ads(text),
  public.member_submit_reward(text, text, text, integer, integer, integer, integer, boolean, text, text),
  public.my_reward_requests(text)
to anon, authenticated;

grant execute on function
  public.admin_set_member_roles(text, boolean, boolean),
  public.admin_review_reward_request(uuid, boolean, text)
to authenticated;

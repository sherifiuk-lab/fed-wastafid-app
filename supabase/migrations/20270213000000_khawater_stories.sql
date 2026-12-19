-- «حالات»: a member posts a photo or a short video that everyone sees for 24 hours, in a row of
-- tall cards above the «خواطر» posts (like stories on the big social apps).
--
--   stories                 one photo or video; gone from the row 24h after it was posted.
--   story_views             who saw it (the author sees the list and the count).
--   story_reports           a member reports one; 3 different members hide it until the admin looks.
--
--   request_story_media()   a one-time upload path (members/<uuid>.<ext>), like post photos.
--   story_create()          publish (10 a day); the file must be this member's finished upload.
--   stories_feed()          the row: one card per member (mine first, then unseen, then seen).
--   story_seen()            «شافها».
--   story_viewers()         mine only: who saw it.
--   story_delete()          mine only.
--   story_report()          someone else's.
--   admin_stories()         reported or recent ones; admin_hide_story() hides or brings back.
--   _stories_cleanup()      every night: drops stories 2 days after they ended.
-- Re-runnable.

create table if not exists public.stories (
  id          uuid primary key default gen_random_uuid(),
  author      text not null references public.members (phone) on delete cascade on update cascade,
  media_url   text not null check (media_url ~ '^https://'),
  media_type  text not null check (media_type in ('image', 'video')),
  poster_url  text not null default '' check (poster_url = '' or poster_url ~ '^https://'),
  width       integer not null default 0 check (width between 0 and 8000),
  height      integer not null default 0 check (height between 0 and 8000),
  caption     text not null default '' check (char_length(caption) <= 150),
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null default now() + interval '24 hours',
  hidden_at   timestamptz
);
create index if not exists stories_live_idx on public.stories (expires_at desc) where hidden_at is null;
create index if not exists stories_author_idx on public.stories (author, created_at desc);

create table if not exists public.story_views (
  story_id uuid not null references public.stories (id) on delete cascade,
  phone    text not null references public.members (phone) on delete cascade on update cascade,
  seen_at  timestamptz not null default now(),
  primary key (story_id, phone)
);
create index if not exists story_views_phone_idx on public.story_views (phone);

create table if not exists public.story_reports (
  story_id   uuid not null references public.stories (id) on delete cascade,
  reporter   text not null references public.members (phone) on delete cascade on update cascade,
  reason     text not null default '' check (char_length(reason) <= 40),
  created_at timestamptz not null default now(),
  primary key (story_id, reporter)
);
create index if not exists story_reports_reporter_idx on public.story_reports (reporter);

do $$
declare
  t text;
begin
  foreach t in array array['stories', 'story_views', 'story_reports'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "%s: admin all" on public.%I', t, t);
    execute format('create policy "%s: admin all" on public.%I for all to authenticated '
                   'using (public.is_admin()) with check (public.is_admin())', t, t);
  end loop;
end $$;

-- What a member may see: live, not hidden, author not banned, nobody blocked anybody.
create or replace function public._story_visible(p_me text, s public.stories)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select case
    when s.author = p_me then s.expires_at > now()
    when s.hidden_at is not null or s.expires_at <= now() then false
    when exists (select 1 from public.member_blocks b
                  where (b.blocker = s.author and b.blocked = p_me)
                     or (b.blocker = p_me and b.blocked = s.author)) then false
    when exists (select 1 from public.members m
                  where m.phone = s.author and m.banned_until is not null and m.banned_until > now()) then false
    else true
  end;
$$;

create or replace function public._story_item(p_me text, s public.stories)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'id', s.id, 'url', s.media_url, 'type', s.media_type, 'poster', s.poster_url,
    'w', s.width, 'h', s.height, 'caption', s.caption, 'created_at', s.created_at,
    'expires_at', s.expires_at,
    'seen', s.author = p_me or exists (select 1 from public.story_views v where v.story_id = s.id and v.phone = p_me),
    'views', case when s.author = p_me
                  then (select count(*) from public.story_views v where v.story_id = s.id) end);
$$;

-- The file must be this member's own upload, finished, on our storage (any image or video type).
create or replace function public._story_media_ok(p_phone text, p_url text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.ad_upload_tickets t
     where t.phone = p_phone
       and t.path ~ '^members/[0-9a-f-]{36}\.(jpg|jpeg|png|webp|gif|mp4|m4v|webm|mov)$'
       and (p_url like '%/storage/v1/object/public/ads/' || t.path
            or (public._media_base() <> ''
                and t.uploaded_at is not null
                and p_url = public._media_base() || '/' || t.path)));
$$;

create or replace function public.request_story_media(p_phone text, p_ext text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ext  text := lower(coalesce(p_ext, ''));
  v_path text;
begin
  if p_phone is null then
    raise exception 'انتهت الجلسة، سجّل الدخول مرة أخرى' using errcode = '28000';
  end if;
  perform public._require_me(p_phone);
  if v_ext not in ('jpg', 'jpeg', 'png', 'webp', 'gif', 'mp4', 'm4v', 'webm', 'mov') then
    raise exception 'نوع الملف غير مدعوم';
  end if;
  if (select count(*) from public.ad_upload_tickets t
       where t.phone = p_phone and t.created_at > now() - interval '1 day') >= 30 then
    raise exception 'وصلت للحد اليومي لرفع الصور، جرّب بكرة';
  end if;
  v_path := 'members/' || gen_random_uuid() || '.' || v_ext;
  insert into public.ad_upload_tickets (path, phone) values (v_path, p_phone);
  delete from public.ad_upload_tickets where created_at < now() - interval '2 days';
  return v_path;
end;
$$;

create or replace function public.story_create(
  p_phone text, p_url text, p_type text, p_w integer default 0, p_h integer default 0,
  p_poster text default null, p_caption text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_caption text := btrim(coalesce(p_caption, ''));
  v_poster  text := btrim(coalesce(p_poster, ''));
  v_s       public.stories;
begin
  if p_phone is null then
    raise exception 'انتهت الجلسة، سجّل الدخول مرة أخرى' using errcode = '28000';
  end if;
  perform public._require_me(p_phone);
  if coalesce(p_type, '') not in ('image', 'video') then
    raise exception 'نوع الملف غير مدعوم';
  end if;
  if not public._story_media_ok(p_phone, p_url) then
    raise exception 'الملف ماوصلش، ارفعه تاني';
  end if;
  if v_poster <> '' and not public._story_media_ok(p_phone, v_poster) then
    v_poster := '';
  end if;
  if char_length(v_caption) > 150 then
    raise exception 'الكلام أطول من ١٥٠ حرف';
  end if;
  if (select count(*) from public.stories s
       where s.author = p_phone and s.created_at > now() - interval '24 hours') >= 10 then
    raise exception 'نزّلت ١٠ حالات النهارده، جرّب بكرة';
  end if;
  insert into public.stories (author, media_url, media_type, poster_url, width, height, caption)
  values (p_phone, p_url, p_type, v_poster,
          least(greatest(coalesce(p_w, 0), 0), 8000), least(greatest(coalesce(p_h, 0), 0), 8000),
          v_caption)
  returning * into v_s;
  return public._story_item(p_phone, v_s);
end;
$$;

create or replace function public.stories_feed(p_phone text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  perform public._require_me(p_phone);
  return coalesce((
    select jsonb_agg(g.card order by g.mine desc, g.all_seen, g.following desc, g.latest desc)
      from (
        select s.author,
               s.author = p_phone as mine,
               exists (select 1 from public.member_follows f
                        where f.follower = p_phone and f.followee = s.author) as following,
               max(s.created_at) as latest,
               bool_and(s.author = p_phone or exists (
                 select 1 from public.story_views v where v.story_id = s.id and v.phone = p_phone)) as all_seen,
               jsonb_build_object(
                 'author', (select jsonb_build_object(
                              'id', m.id,
                              'name', array_to_string((regexp_split_to_array(trim(m.name), '\s+'))[1:2], ' '),
                              'avatar', coalesce(m.avatar, ''))
                              from public.members m where m.phone = s.author),
                 'mine', s.author = p_phone,
                 'all_seen', bool_and(s.author = p_phone or exists (
                   select 1 from public.story_views v where v.story_id = s.id and v.phone = p_phone)),
                 'items', jsonb_agg(public._story_item(p_phone, s) order by s.created_at)) as card
          from public.stories s
         where s.expires_at > now()
           and public._story_visible(p_phone, s)
         group by s.author
         order by (s.author = p_phone) desc, max(s.created_at) desc
         limit 60) g), '[]'::jsonb);
end;
$$;

create or replace function public.story_seen(p_phone text, p_story uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_s public.stories;
begin
  perform public._require_me(p_phone);
  select * into v_s from public.stories where id = p_story;
  if not found or v_s.author = p_phone or not public._story_visible(p_phone, v_s) then
    return;
  end if;
  insert into public.story_views (story_id, phone) values (p_story, p_phone)
  on conflict do nothing;
end;
$$;

create or replace function public.story_viewers(p_phone text, p_story uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  perform public._require_me(p_phone);
  if not exists (select 1 from public.stories s where s.id = p_story and s.author = p_phone) then
    raise exception 'الحالة دي مش بتاعتك';
  end if;
  return jsonb_build_object(
    'count', (select count(*) from public.story_views v where v.story_id = p_story),
    'people', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', m.id,
               'name', array_to_string((regexp_split_to_array(trim(m.name), '\s+'))[1:2], ' '),
               'avatar', coalesce(m.avatar, ''),
               'seen_at', v.seen_at) order by v.seen_at desc)
        from (select * from public.story_views v where v.story_id = p_story
               order by v.seen_at desc limit 200) v
        join public.members m on m.phone = v.phone), '[]'::jsonb));
end;
$$;

create or replace function public.story_delete(p_phone text, p_story uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public._require_me(p_phone);
  delete from public.stories s where s.id = p_story and s.author = p_phone;
  if not found then
    raise exception 'الحالة دي مش بتاعتك';
  end if;
end;
$$;

create or replace function public.story_report(p_phone text, p_story uuid, p_reason text default '')
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_s public.stories;
begin
  perform public._require_me(p_phone);
  select * into v_s from public.stories where id = p_story;
  if not found or not public._story_visible(p_phone, v_s) then
    raise exception 'الحالة دي مش متاحة';
  end if;
  if v_s.author = p_phone then
    raise exception 'دي حالتك إنت';
  end if;
  insert into public.story_reports (story_id, reporter, reason)
  values (p_story, p_phone, left(btrim(coalesce(p_reason, '')), 40))
  on conflict do nothing;
  -- Three different members: out of the row until the admin looks.
  if (select count(*) from public.story_reports r where r.story_id = p_story) >= 3 then
    update public.stories set hidden_at = coalesce(hidden_at, now()) where id = p_story;
  end if;
end;
$$;

create or replace function public.admin_stories(p_filter text default 'reported')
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
  return coalesce((
    select jsonb_agg(x order by x.reports desc, x.created_at desc) from (
      select s.id, s.media_url as url, s.media_type as type, s.poster_url as poster, s.caption,
             s.created_at, s.expires_at, s.hidden_at is not null as hidden,
             m.name as author, m.phone,
             (select count(*) from public.story_reports r where r.story_id = s.id) as reports,
             (select count(*) from public.story_views v where v.story_id = s.id) as views
        from public.stories s join public.members m on m.phone = s.author
       where case when p_filter = 'recent' then s.created_at > now() - interval '2 days'
                  when p_filter = 'hidden' then s.hidden_at is not null
                  else exists (select 1 from public.story_reports r where r.story_id = s.id) end
       order by s.created_at desc limit 100) x), '[]'::jsonb);
end;
$$;

create or replace function public.admin_hide_story(p_story uuid, p_hide boolean)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'لا تملك صلاحية تنفيذ هذه العملية';
  end if;
  update public.stories
     set hidden_at = case when coalesce(p_hide, true) then coalesce(hidden_at, now()) end
   where id = p_story;
  if not found then
    raise exception 'الحالة دي مش موجودة';
  end if;
  -- Brought back: the reports that hid it are settled.
  if not coalesce(p_hide, true) then
    delete from public.story_reports where story_id = p_story;
  end if;
  return jsonb_build_object('hidden', coalesce(p_hide, true));
end;
$$;

create or replace function public._stories_cleanup()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  n integer;
begin
  delete from public.stories where expires_at < now() - interval '2 days';
  get diagnostics n = row_count;
  return n;
end;
$$;

revoke execute on function
  public._story_visible(text, public.stories),
  public._story_item(text, public.stories),
  public._story_media_ok(text, text),
  public._stories_cleanup(),
  public.request_story_media(text, text),
  public.story_create(text, text, text, integer, integer, text, text),
  public.stories_feed(text),
  public.story_seen(text, uuid),
  public.story_viewers(text, uuid),
  public.story_delete(text, uuid),
  public.story_report(text, uuid, text),
  public.admin_stories(text),
  public.admin_hide_story(uuid, boolean)
from public, anon, authenticated;

grant execute on function
  public.request_story_media(text, text),
  public.story_create(text, text, text, integer, integer, text, text),
  public.stories_feed(text),
  public.story_seen(text, uuid),
  public.story_viewers(text, uuid),
  public.story_delete(text, uuid),
  public.story_report(text, uuid, text)
to anon, authenticated;
grant execute on function public.admin_stories(text), public.admin_hide_story(uuid, boolean) to authenticated;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('fw-stories-cleanup', '41 2 * * *', 'select public._stories_cleanup()');
  end if;
end $$;

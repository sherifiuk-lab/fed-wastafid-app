-- Two things for the admin on «الرئيسية». Re-runnable.
--
-- 1. How much one member may post in a day, set in the admin («الخواطر» ← «الحدود»); 0 = no limit:
--      settings.khawater_max_texts (0), khawater_max_photos (30), khawater_max_videos (15).
--    It replaces the fixed thirty uploads and ten statuses a day, which counted photos, videos,
--    link previews and ads together. The day is Cairo's; deleting a post does not give it back.
--    Pieces of a broadcast do not count, and neither does what an admin posts.
-- 2. ⋯ on any post, for an admin: pin, keep for good (the cleanup skips it), hide, delete.

insert into public.settings (key, value) values
  ('khawater_max_texts', '0'::jsonb), ('khawater_max_photos', '30'::jsonb), ('khawater_max_videos', '15'::jsonb)
on conflict (key) do nothing;

create table if not exists public.khawater_days (
  phone text    not null references public.members (phone) on delete cascade on update cascade,
  day   date    not null,
  kind  text    not null check (kind in ('text', 'photo', 'video')),
  n     integer not null default 0,
  primary key (phone, day, kind)
);
alter table public.khawater_days enable row level security;
revoke all on public.khawater_days from public, anon, authenticated;

create or replace function public._khawater_max(p_kind text)
returns integer language sql stable security definer set search_path = public as $$
  select case p_kind when 'text' then public._setting_int('khawater_max_texts', 0)
                     when 'photo' then public._setting_int('khawater_max_photos', 30)
                     else public._setting_int('khawater_max_videos', 15) end;
$$;

-- Refuses one more of this kind today; p_add: counts it.
create or replace function public._khawater_count(p_phone text, p_kind text, p_add boolean)
returns void language plpgsql volatile security definer set search_path = public as $$
declare
  v_max integer := public._khawater_max(p_kind);
  v_day date := (now() at time zone 'Africa/Cairo')::date;
  v_n   integer;
begin
  if public.is_admin() then
    return;
  end if;
  if p_add then
    insert into public.khawater_days as d (phone, day, kind, n) values (p_phone, v_day, p_kind, 1)
    on conflict (phone, day, kind) do update set n = d.n + 1 returning n into v_n;
    delete from public.khawater_days where phone = p_phone and day < v_day - 7;
  else
    select coalesce(max(n), 0) + 1 into v_n from public.khawater_days
     where phone = p_phone and day = v_day and kind = p_kind;
  end if;
  if v_max > 0 and v_n > v_max then
    raise exception '%', case p_kind
      when 'text' then 'وصلت لحد الخواطر المكتوبة النهارده (' || v_max || ')، كمّل بكرة'
      when 'photo' then 'وصلت لحد الصور النهارده (' || v_max || ')، كمّل بكرة'
      else 'وصلت لحد الفيديوهات النهارده (' || v_max || ')، كمّل بكرة' end;
  end if;
end;
$$;

-- Asked before a long upload, so nobody waits for a video only to be refused.
create or replace function public.khawater_can(p_phone text, p_kind text)
returns void language plpgsql stable security definer set search_path = public as $$
begin
  if p_phone is null then
    raise exception 'انتهت الجلسة، سجّل الدخول مرة أخرى' using errcode = '28000';
  end if;
  perform public._require_me(p_phone);
  if coalesce(p_kind, '') not in ('text', 'photo', 'video') then
    raise exception 'نوع الملف غير مدعوم';
  end if;
  perform public._khawater_count(p_phone, p_kind, false);
end;
$$;

-- Files one member may send up in a day: room for the limits above (a video brings its still, words
-- bring their link preview), and still a stop for someone who only wants to fill the storage.
create or replace function public._upload_cap()
returns integer language sql stable security definer set search_path = public as $$
  select greatest(100, 50
    + coalesce(nullif(public._khawater_max('text'), 0), 50)
    + coalesce(nullif(public._khawater_max('photo'), 0), 200)
    + 2 * coalesce(nullif(public._khawater_max('video'), 0), 100));
$$;

create or replace function public.post_create(
  p_phone text, p_body text, p_visibility text default 'public', p_bg text default null,
  p_mood text default null, p_question uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_body text := btrim(coalesce(p_body, ''));
  v_p    public.posts;
begin
  perform public._require_me(p_phone);
  if v_body = '' then
    raise exception 'اكتب حاجة الأول';
  end if;
  if char_length(v_body) > 500 then
    raise exception 'الخاطرة أطول من ٥٠٠ حرف';
  end if;
  if coalesce(p_visibility, '') not in ('public', 'followers', 'private') then
    raise exception 'اختار مين يشوفها';
  end if;
  perform public._khawater_count(p_phone, 'text', true);
  insert into public.posts (author, body, bg, mood, visibility, question_id)
  values (p_phone, v_body, public._post_bg(p_bg, v_body), public._post_mood(p_mood), p_visibility,
          (select q.id from public.daily_questions q where q.id = p_question))
  returning * into v_p;
  return public._post_card(p_phone, v_p);
end;
$$;

create or replace function public.post_create_v2(
  p_phone text, p_body text, p_visibility text default 'public', p_bg text default null,
  p_mood text default null, p_question uuid default null, p_image text default null,
  p_image_w integer default null, p_image_h integer default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_body  text := btrim(coalesce(p_body, ''));
  v_image text := btrim(coalesce(p_image, ''));
  v_p     public.posts;
begin
  if p_phone is null then
    raise exception 'انتهت الجلسة، سجّل الدخول مرة أخرى' using errcode = '28000';
  end if;
  perform public._require_me(p_phone);
  if v_body = '' and v_image = '' then
    raise exception 'اكتب حاجة الأول';
  end if;
  if char_length(v_body) > 500 then
    raise exception 'الخاطرة أطول من ٥٠٠ حرف';
  end if;
  if coalesce(p_visibility, '') not in ('public', 'followers', 'private') then
    raise exception 'اختار مين يشوفها';
  end if;
  if v_image <> '' and (not public._post_image_ok(p_phone, v_image)
                        or coalesce(p_image_w, 0) not between 1 and 10000
                        or coalesce(p_image_h, 0) not between 1 and 10000) then
    raise exception 'الصورة مش سليمة، اختارها تاني';
  end if;
  perform public._khawater_count(p_phone, case when v_image = '' then 'text' else 'photo' end, true);
  insert into public.posts (author, body, bg, mood, visibility, question_id, image_url, image_w, image_h)
  values (p_phone, v_body,
          case when v_image = '' then public._post_bg(p_bg, v_body) end,
          public._post_mood(p_mood), p_visibility,
          (select q.id from public.daily_questions q where q.id = p_question),
          v_image,
          case when v_image = '' then 0 else p_image_w end,
          case when v_image = '' then 0 else p_image_h end)
  returning * into v_p;
  return public._post_card(p_phone, v_p);
end;
$$;

create or replace function public.story_create(
  p_phone text, p_url text, p_type text, p_w integer default 0, p_h integer default 0,
  p_poster text default null, p_caption text default null, p_post boolean default true)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_caption text := btrim(coalesce(p_caption, ''));
  v_poster  text := btrim(coalesce(p_poster, ''));
  v_w       integer := least(greatest(coalesce(p_w, 0), 0), 8000);
  v_h       integer := least(greatest(coalesce(p_h, 0), 0), 8000);
  v_post    uuid;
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
  perform public._khawater_count(p_phone, case p_type when 'video' then 'video' else 'photo' end, true);
  if coalesce(p_post, true) then
    -- The photo (or the video's still) is also the post's picture, so older app versions show it.
    insert into public.posts (author, body, visibility, image_url, image_w, image_h,
                              reel_url, reel_type, reel_poster)
    values (p_phone, v_caption, 'public', case when p_type = 'image' then p_url else v_poster end,
            v_w, v_h, p_url, p_type, v_poster)
    returning id into v_post;
  end if;
  insert into public.stories (author, media_url, media_type, poster_url, width, height, caption,
                              expires_at, post_id)
  values (p_phone, p_url, p_type, v_poster, v_w, v_h, v_caption,
          now() + make_interval(hours => public._story_hours()), v_post)
  returning * into v_s;
  return public._story_item(p_phone, v_s);
end;
$$;

create or replace function public.request_post_photo(p_phone text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_path text;
begin
  if p_phone is null then
    raise exception 'انتهت الجلسة، سجّل الدخول مرة أخرى' using errcode = '28000';
  end if;
  perform public._require_me(p_phone);
  if (select count(*) from public.ad_upload_tickets t
       where t.phone = p_phone and t.created_at > now() - interval '1 day') >= public._upload_cap() then
    raise exception 'وصلت للحد اليومي لرفع الصور، جرّب بكرة';
  end if;
  v_path := 'members/' || gen_random_uuid() || '.jpg';
  insert into public.ad_upload_tickets (path, phone) values (v_path, p_phone);
  delete from public.ad_upload_tickets where created_at < now() - interval '2 days';
  return v_path;
end;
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
       where t.phone = p_phone and t.created_at > now() - interval '1 day') >= public._upload_cap() then
    raise exception 'وصلت للحد اليومي لرفع الصور، جرّب بكرة';
  end if;
  v_path := 'members/' || gen_random_uuid() || '.' || v_ext;
  insert into public.ad_upload_tickets (path, phone) values (v_path, p_phone);
  delete from public.ad_upload_tickets where created_at < now() - interval '2 days';
  return v_path;
end;
$$;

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
       where t.phone = p_phone and t.created_at > now() - interval '1 day') >= public._upload_cap() then
    raise exception 'وصلت للحد اليومي لرفع الملفات، جرّب بكرة';
  end if;
  v_path := 'members/' || gen_random_uuid() || '.' || v_ext;
  insert into public.ad_upload_tickets (path, phone) values (v_path, p_phone);
  delete from public.ad_upload_tickets where created_at < now() - interval '2 days';
  return v_path;
end;
$$;

-- Kept for good ------------------------------------------------------------
alter table public.posts add column if not exists kept boolean not null default false;

create or replace function public._post_due_at(p public.posts)
returns timestamptz language sql stable security definer set search_path = public as $$
  select case
    when p.pinned_at is not null or p.kept or (p.image_url = '' and p.reel_url = '') then null
    when p.reel_url <> '' and p.reel_type = 'video'
      then p.created_at + make_interval(days => greatest(7, public._setting_int('media_video_days', 14)))
    else p.created_at + make_interval(days => greatest(7, public._setting_int('media_photo_days', 30)))
  end;
$$;

create or replace function public._media_trial(
  p_ahead integer default 0, p_video_days integer default 14, p_photo_days integer default 30)
returns table (what text, items bigint, files bigint, mb numeric)
language sql stable security definer set search_path = public as $$
  with old as (
    select p.*,
           case when p.reel_type = 'video' and p.reel_url <> '' then 'video' else 'photo' end as kind,
           case when p.pinned_at is not null or p.kept then 'pinned'
                else 'go' end as fate
      from public.posts p
     where p.image_url <> '' or p.reel_url <> ''
  ), due as (
    select * from old o
     where o.created_at < now() + make_interval(days => p_ahead)
             - make_interval(days => case o.kind when 'video' then p_video_days else p_photo_days end)
  ), due_files as (
    select distinct d.kind, d.fate, public._media_path(u) as path
      from due d, unnest(array[d.image_url, d.reel_url, d.reel_poster, d.share_image]) u
  )
  select case d.fate when 'go' then 'delete: ' else 'keep (' || d.fate || '): ' end || d.kind,
         count(*),
         (select count(*) from due_files f join public.media_files m using (path)
           where f.kind = d.kind and f.fate = d.fate),
         (select round(coalesce(sum(m.bytes), 0) / 1048576.0, 1) from due_files f join public.media_files m using (path)
           where f.kind = d.kind and f.fate = d.fate)
    from due d group by d.fate, d.kind
  union all
  select 'left behind: nothing shows them', count(*), count(*), round(coalesce(sum(m.bytes), 0) / 1048576.0, 1)
    from public.media_files m
   where m.uploaded_at < now() - interval '2 days' and m.path = public._media_path(m.path)
     and not exists (select 1 from public._media_used() u where u.path = m.path)
  union all
  select 'all files', count(*), count(*), round(coalesce(sum(m.bytes), 0) / 1048576.0, 1) from public.media_files m
  order by 1;
$$;

-- The admin's ⋯ --------------------------------------------------------------
create or replace function public.admin_post_info(p_post uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then
    raise exception 'لا تملك صلاحية تنفيذ هذه العملية';
  end if;
  return (select jsonb_build_object(
            'pinned', p.pinned_at is not null, 'kept', p.kept, 'hidden', p.hidden_at is not null,
            'media', p.image_url <> '' or p.reel_url <> '',
            'public', p.visibility = 'public',
            'reports', (select count(*) from public.post_reports r where r.post_id = p.id),
            'phone', m.phone, 'name', m.name)
            from public.posts p join public.members m on m.phone = p.author where p.id = p_post);
end;
$$;

create or replace function public.admin_keep_post(p_post uuid, p_keep boolean)
returns void language plpgsql volatile security definer set search_path = public as $$
begin
  if not public.is_admin() then
    raise exception 'لا تملك صلاحية تنفيذ هذه العملية';
  end if;
  -- Let go later, it is told again and gets its three days.
  update public.posts set kept = coalesce(p_keep, false), goes_told_at = null where id = p_post;
end;
$$;

create or replace function public.admin_delete_post(p_post uuid)
returns void language plpgsql volatile security definer set search_path = public as $$
declare
  v_p public.posts;
begin
  if not public.is_admin() then
    raise exception 'لا تملك صلاحية تنفيذ هذه العملية';
  end if;
  delete from public.posts where id = p_post returning * into v_p;
  if v_p.id is null then
    return;
  end if;
  delete from public.user_notifications n where n.data ->> 'post' = p_post::text;
  perform public._notify(v_p.author, 'system', 'خاطرتك اتمسحت',
    case when v_p.body = '' then 'الإدارة مسحت خاطرة ليك لأنها مخالفة لقواعد المجتمع.'
         else 'الإدارة مسحت خاطرة «' || left(v_p.body, 50) || '» لأنها مخالفة لقواعد المجتمع.' end,
    jsonb_build_object('route', '/khawater'), false);
end;
$$;

revoke all on function public._khawater_max(text), public._khawater_count(text, text, boolean), public._upload_cap(),
  public.khawater_can(text, text), public._post_due_at(public.posts), public._media_trial(integer, integer, integer),
  public.admin_post_info(uuid), public.admin_keep_post(uuid, boolean), public.admin_delete_post(uuid)
  from public, anon, authenticated;
grant execute on function public.khawater_can(text, text) to anon, authenticated;
grant execute on function public.admin_post_info(uuid), public.admin_keep_post(uuid, boolean),
  public.admin_delete_post(uuid) to authenticated;
notify pgrst, 'reload schema';

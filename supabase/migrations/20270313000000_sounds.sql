-- «🎵 أضف صوت»: the sounds a member may put on a video before it is published. Re-runnable.
--
-- The phone mixes the sound into the video by itself; the database only keeps the list. `credit` says
-- where a sound came from and under which licence. A sound that came with the app (`builtin`) lives on
-- the site (/sounds/…); one the admin adds goes to the bucket like other admin files.

create table if not exists public.sounds (
  id          uuid primary key default gen_random_uuid(),
  builtin     text unique,
  title       text not null check (char_length(title) between 1 and 80),
  artist      text not null default '' check (char_length(artist) <= 80),
  category    text not null check (category in ('dua', 'tawasheeh', 'music', 'arabic', 'foreign')),
  url         text not null check (url ~ '^https?://'),
  duration_ms integer not null check (duration_ms between 1000 and 1200000),
  credit      text not null default '' check (char_length(credit) <= 300),
  hidden      boolean not null default false,
  created_at  timestamptz not null default now()
);
alter table public.sounds enable row level security;
revoke all on public.sounds from public, anon, authenticated;

create or replace function public.sounds_list()
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', s.id, 'title', s.title, 'artist', s.artist, 'category', s.category, 'url', s.url,
           'duration_ms', s.duration_ms, 'credit', s.credit)
           order by s.builtin is not null, s.created_at desc, s.title), '[]'::jsonb)
    from public.sounds s where not s.hidden;
$$;

create or replace function public.admin_sounds()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then
    raise exception 'لا تملك صلاحية تنفيذ هذه العملية';
  end if;
  return coalesce((select jsonb_agg(to_jsonb(s) - 'builtin' || jsonb_build_object('builtin', s.builtin is not null)
                            order by s.builtin is not null, s.created_at desc, s.title)
                     from public.sounds s), '[]'::jsonb);
end;
$$;

-- A one-time path for one sound file; claim_media_upload() takes it like the others.
create or replace function public.admin_request_sound(p_ext text)
returns text language plpgsql volatile security definer set search_path = public as $$
declare
  v_path text;
begin
  if not public.is_admin() then
    raise exception 'لا تملك صلاحية تنفيذ هذه العملية';
  end if;
  if lower(coalesce(p_ext, '')) not in ('mp3', 'm4a') then
    raise exception 'نوع الملف غير مدعوم';
  end if;
  v_path := 'admin/' || gen_random_uuid() || '.' || lower(p_ext);
  insert into public.ad_upload_tickets (path, phone) values (v_path, '');
  return v_path;
end;
$$;

create or replace function public.admin_add_sound(
  p_title text, p_artist text, p_category text, p_url text, p_duration_ms integer, p_credit text default '')
returns uuid language plpgsql volatile security definer set search_path = public as $$
declare
  v_id uuid;
begin
  if not public.is_admin() then
    raise exception 'لا تملك صلاحية تنفيذ هذه العملية';
  end if;
  if char_length(trim(coalesce(p_title, ''))) not between 1 and 80 then
    raise exception 'اكتب اسم المقطع';
  end if;
  if coalesce(p_category, '') not in ('dua', 'tawasheeh', 'music', 'arabic', 'foreign') then
    raise exception 'اختار نوع المقطع';
  end if;
  if coalesce(p_url, '') !~ '^https?://' or coalesce(p_duration_ms, 0) not between 1000 and 1200000 then
    raise exception 'ملف الصوت مش سليم';
  end if;
  insert into public.sounds (title, artist, category, url, duration_ms, credit)
  values (trim(p_title), left(trim(coalesce(p_artist, '')), 80), p_category, p_url, p_duration_ms,
          left(trim(coalesce(p_credit, '')), 300))
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.admin_hide_sound(p_sound uuid, p_hide boolean)
returns void language plpgsql volatile security definer set search_path = public as $$
begin
  if not public.is_admin() then
    raise exception 'لا تملك صلاحية تنفيذ هذه العملية';
  end if;
  update public.sounds set hidden = coalesce(p_hide, true) where id = p_sound;
end;
$$;

-- Videos that already have the sound keep it: it is part of the file. One that came with the app is
-- only hidden, so the next version of its list does not bring it back.
create or replace function public.admin_delete_sound(p_sound uuid)
returns void language plpgsql volatile security definer set search_path = public as $$
begin
  if not public.is_admin() then
    raise exception 'لا تملك صلاحية تنفيذ هذه العملية';
  end if;
  delete from public.sounds where id = p_sound and builtin is null;
  update public.sounds set hidden = true where id = p_sound;
end;
$$;

-- As before, plus sounds (admin paths only).
create or replace function public.claim_media_upload(p_path text, p_bytes bigint, p_mime text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_path text;
begin
  if coalesce(p_path, '') !~ '^(members|admin)/[0-9a-f-]{36}\.[a-z0-9]{2,4}$' then
    raise exception 'مسار الملف غير صحيح';
  end if;
  if coalesce(p_bytes, 0) < 1 or p_bytes > 52428800 then
    raise exception 'الملف أكبر من 50 ميجا';
  end if;
  -- A sound: only what the admin adds to «أضف صوت».
  if coalesce(p_mime, '') !~ '^(image|video)/[a-z0-9.+-]+$'
     and not (p_path like 'admin/%' and coalesce(p_mime, '') in ('audio/mpeg', 'audio/mp4')) then
    raise exception 'نوع الملف غير مدعوم';
  end if;

  update public.ad_upload_tickets t
     set uploaded_at = now(), bytes = p_bytes, mime = p_mime
   where t.path = p_path
     and t.uploaded_at is null and t.refused_at is null
     and t.created_at > now() - interval '1 hour'
  returning t.path into v_path;

  if v_path is null then
    raise exception 'إذن الرفع انتهى، جرّب تاني';
  end if;
  return true;
end;
$$;

-- As before, plus the sounds, so the nightly cleanup keeps their files.
create or replace function public._media_used()
returns table (path text) language sql stable security definer set search_path = public as $$
  select distinct x.path from (
    select public._media_path(u) as path from public.posts p,
      unnest(array[p.image_url, p.reel_url, p.reel_poster, p.share_image]) u
    union all select public._media_path(u) from public.stories s, unnest(array[s.media_url, s.poster_url]) u
    union all select public._media_path(u) from public.ads a, unnest(array[a.url, a.poster_url]) u
    union all select public._media_path(u) from public.members m, unnest(array[m.avatar, m.avatar_hd]) u
              where u not like 'data:%'
    union all select public._media_path(s.value #>> '{}') from public.settings s
    union all select public._media_path(x.url) from public.sounds x
  ) x where x.path is not null;
$$;

revoke all on function public.admin_sounds(), public.admin_request_sound(text),
  public.admin_add_sound(text, text, text, text, integer, text), public.admin_hide_sound(uuid, boolean),
  public.admin_delete_sound(uuid), public.sounds_list() from public, anon, authenticated;
grant execute on function public.sounds_list() to anon, authenticated;
grant execute on function public.admin_sounds(), public.admin_request_sound(text),
  public.admin_add_sound(text, text, text, text, integer, text), public.admin_hide_sound(uuid, boolean),
  public.admin_delete_sound(uuid) to authenticated;
notify pgrst, 'reload schema';

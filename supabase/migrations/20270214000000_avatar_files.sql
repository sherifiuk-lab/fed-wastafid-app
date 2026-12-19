-- Profile photos as files on R2 (WebP) instead of base64 text in members.avatar / avatar_hd.
-- Lists that show faces (the feed, comments, the tree) carried up to 60 KB of text per face;
-- now they carry one short address, and phones cache the picture.
--
--   request_avatar_upload()  a one-time members/<uuid>.webp|jpg path, like post photos.
--   set_my_avatar_v3()       saves the two addresses (thumbnail and big copy); '' removes the photo.
--   my_photo_data()          the old base64 copies, only while they are still base64: the app
--                            moves them to files by itself the next time the member opens it.
--   set_my_avatar_v2() stays for old app versions (base64 still accepted and still shown).
-- Re-runnable.

create or replace function public.request_avatar_upload(p_phone text, p_ext text)
returns text
language plpgsql
security definer
set search_path = public
as $$
begin
  if lower(coalesce(p_ext, '')) not in ('webp', 'jpg') then
    raise exception 'نوع الملف غير مدعوم';
  end if;
  -- Same tickets and daily cap as story files (members/<uuid>.<ext>).
  return public.request_story_media(p_phone, lower(p_ext));
end;
$$;

create or replace function public.set_my_avatar_v3(p_phone text, p_url text, p_url_hd text default '')
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_url text := btrim(coalesce(p_url, ''));
  v_hd  text := btrim(coalesce(p_url_hd, ''));
begin
  perform public._require_me(p_phone);
  if v_url = '' then
    update public.members set avatar = '', avatar_hd = '' where phone = p_phone;
    return jsonb_build_object('ok', true);
  end if;
  if v_url !~ '\.(webp|jpg)$' or not public._story_media_ok(p_phone, v_url)
     or (v_hd <> '' and (v_hd !~ '\.(webp|jpg)$' or not public._story_media_ok(p_phone, v_hd))) then
    raise exception 'الصورة ماوصلتش، ارفعها تاني';
  end if;
  update public.members
     set avatar = v_url, avatar_hd = coalesce(nullif(v_hd, ''), v_url)
   where phone = p_phone;
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.my_photo_data(p_phone text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_m public.members;
begin
  perform public._require_me(p_phone);
  select * into v_m from public.members where phone = p_phone;
  if not found or coalesce(v_m.avatar, '') not like 'data:image/%' then
    return null;
  end if;
  return jsonb_build_object(
    'small', v_m.avatar,
    'big', case when coalesce(v_m.avatar_hd, '') like 'data:image/%' then v_m.avatar_hd else '' end);
end;
$$;

revoke execute on function
  public.request_avatar_upload(text, text),
  public.set_my_avatar_v3(text, text, text),
  public.my_photo_data(text)
from public, anon, authenticated;
grant execute on function
  public.request_avatar_upload(text, text),
  public.set_my_avatar_v3(text, text, text),
  public.my_photo_data(text)
to anon, authenticated;

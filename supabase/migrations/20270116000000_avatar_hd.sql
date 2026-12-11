-- Sharper profile photos (owner request, 2026-12-11).
-- members.avatar stays the small 128px thumbnail that every list carries (light traffic).
-- members.avatar_hd is a 512px copy, read only by member_photo(): the member page and the
-- full-screen photo viewer. Old photos have no copy, so member_photo() falls back to the thumbnail.
-- Re-runnable.

alter table public.members add column if not exists avatar_hd text not null default '';

-- Old clients: a new or removed thumbnail drops the big copy, so the two never disagree.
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
  update public.members set avatar = coalesce(p_avatar, ''), avatar_hd = '' where phone = p_phone;
  return jsonb_build_object('ok', true);
end;
$$;

-- The thumbnail and its big copy, saved together ('' and '' removes the photo).
create or replace function public.set_my_avatar_v2(p_phone text, p_avatar text, p_avatar_hd text)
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
  if coalesce(p_avatar_hd, '') <> ''
     and (coalesce(p_avatar, '') = ''
          or p_avatar_hd !~ '^data:image/(jpeg|png|webp);base64,'
          or char_length(p_avatar_hd) > 200000) then
    raise exception 'الصورة كبيرة أو صيغتها غير مدعومة';
  end if;
  update public.members
     set avatar = coalesce(p_avatar, ''), avatar_hd = coalesce(p_avatar_hd, '')
   where phone = p_phone;
  return jsonb_build_object('ok', true);
end;
$$;

-- A member's sharpest photo (the same people public_member_card shows), or '' when none.
create or replace function public.member_photo(p_id uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(nullif(m.avatar_hd, ''), m.avatar, '')
    from public.members m
   where m.id = p_id and m.pin_hash is not null and (m.banned_until is null or m.banned_until < now());
$$;

revoke execute on function public.set_my_avatar_v2(text, text, text) from public, anon, authenticated;
grant execute on function public.set_my_avatar_v2(text, text, text) to anon, authenticated;
revoke execute on function public.member_photo(uuid) from public, anon, authenticated;
grant execute on function public.member_photo(uuid) to anon, authenticated;

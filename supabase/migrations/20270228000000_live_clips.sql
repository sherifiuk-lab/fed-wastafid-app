-- «البث المباشر» kept as reels: while an advertiser broadcasts, the phone records it and posts
-- each piece (about 40 MB) to «خواطر» as a reel, if the host left «احفظ البث» on.
--
--   live_clip()   posts one recorded piece; the file came up with a request_story_media() ticket.
--   live_share_card()  what a shared link (functions/l) may show strangers about a broadcast.
--
-- Nothing is posted from a broadcast the admin stopped. Re-runnable.

alter table public.live_streams add column if not exists clips integer not null default 0;

create or replace function public.live_clip(
  p_phone text, p_stream uuid, p_url text, p_w integer, p_h integer, p_poster text default null)
returns uuid language plpgsql volatile security definer set search_path = public as $$
declare
  v_s      public.live_streams;
  v_poster text := btrim(coalesce(p_poster, ''));
  v_post   uuid;
begin
  perform public._live_me(p_phone);
  if coalesce(p_url, '') !~ '\.(mp4|webm)$' or not public._story_media_ok(p_phone, p_url) then
    raise exception 'الملف ماوصلش، ارفعه تاني';
  end if;
  if coalesce(p_w, 0) not between 1 and 8000 or coalesce(p_h, 0) not between 1 and 8000 then
    raise exception 'الفيديو مش سليم';
  end if;
  if v_poster !~ '\.(jpg|jpeg|png|webp)$' or not public._story_media_ok(p_phone, v_poster) then
    v_poster := '';
  end if;
  -- The row lock makes a repeated call wait, then find the post the first one made.
  select * into v_s from public.live_streams where id = p_stream and host = p_phone for update;
  if v_s.id is null or v_s.started_at is null or v_s.ended_by = 'admin'
     or v_s.ended_at < now() - interval '1 hour' then
    raise exception 'البث ده مابيتحفظش منه مقاطع';
  end if;
  select p.id into v_post from public.posts p where p.author = p_phone and p.reel_url = p_url limit 1;
  if v_post is not null then
    return v_post;
  end if;
  if v_s.clips >= 15 then
    raise exception 'وصلت لأقصى عدد مقاطع من بث واحد';
  end if;
  update public.live_streams set clips = clips + 1 where id = p_stream;
  insert into public.posts (author, body, visibility, image_url, image_w, image_h, reel_url, reel_type, reel_poster)
  values (p_phone,
          case when v_s.title = '' then 'مقطع من البث المباشر' else 'من البث المباشر: ' || v_s.title end
            || case when v_s.clips > 0 then ' (' || (v_s.clips + 1) || ')' else '' end,
          'public', v_poster, p_w, p_h, p_url, 'video', v_poster)
  returning id into v_post;
  return v_post;
end;
$$;

create or replace function public.live_share_card(p_stream uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', s.id, 'name', public._short_name(s.host), 'title', s.title,
                            'image', coalesce(m.avatar, ''),
                            'live', s.status = 'live' and s.last_seen_at > now() - interval '60 seconds')
    from public.live_streams s join public.members m on m.phone = s.host
   where s.id = p_stream and s.started_at is not null and s.ended_by is distinct from 'admin'
     and public._setting_int('live_on', 0) = 1
     and (m.banned_until is null or m.banned_until <= now());
$$;
revoke all on function public.live_share_card(uuid) from public, anon, authenticated;
grant execute on function public.live_share_card(uuid) to anon, authenticated;

revoke all on function public.live_clip(text, uuid, text, integer, integer, text) from public, anon, authenticated;
grant execute on function public.live_clip(text, uuid, text, integer, integer, text) to anon, authenticated;
notify pgrst, 'reload schema';

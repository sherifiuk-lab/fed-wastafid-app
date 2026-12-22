-- «خواطر»: a member can publish as many posts as they like (22 Dec 2026, the owner's request). The
-- old «5 a day» stop is gone from post_create and post_create_v2; only the points stop at a limit
-- (khawater_daily_posts_cap and khawater_daily_points_cap, «مصادر النقاط»).
-- Same names, arguments and grants; nothing else in them changes. Re-runnable.
-- Undo: run post_create from 20270104000000_khawater.sql and post_create_v2 from
--       20270201000000_khawater_photos.sql again.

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

-- Shared posts show the post itself on Facebook and WhatsApp, not the app's logo.
--
-- The share link is https://rontab.com/p/<post>?r=… . Link previews never see what comes after
-- «#», so the old …#/khawater/<post> link always showed the home page's picture. The page at
-- /p/<post> (functions/p/[id].ts) reads post_share_card() and answers with the post's picture,
-- the author's name and the start of the words, then sends people on to the post in the app.
--
--   posts.share_image            a picture of a words-only post, drawn on the author's phone
--   post_set_share_image(...)     the author saves it (an uploaded .jpg, like a post photo)
--   post_share_card(post)         what a link preview may show: public posts only, for anyone

alter table public.posts add column if not exists share_image text not null default '';

-- New words or another colour: the old picture of them no longer fits.
create or replace function public._post_share_image_reset()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.body is distinct from old.body or new.bg is distinct from old.bg then
    new.share_image := '';
  end if;
  return new;
end;
$$;

drop trigger if exists posts_share_image_reset on public.posts;
create trigger posts_share_image_reset
  before update of body, bg on public.posts
  for each row execute function public._post_share_image_reset();

create or replace function public.post_set_share_image(p_phone text, p_post uuid, p_url text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_phone is null then
    raise exception 'انتهت الجلسة، سجّل الدخول مرة أخرى' using errcode = '28000';
  end if;
  perform public._require_me(p_phone);
  if not public._post_image_ok(p_phone, p_url) then
    raise exception 'الصورة مش سليمة، اختارها تاني';
  end if;
  -- Only the author, and only for words: a photo or a reel is its own picture.
  update public.posts p set share_image = p_url
   where p.id = p_post and p.author = p_phone and p.image_url = '' and p.reel_url = '';
  if not found then
    raise exception 'الخاطرة دي مش متاحة';
  end if;
end;
$$;

create or replace function public.post_share_card(p_post uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
           'id', p.id,
           'name', public._short_name(p.author),
           'body', left(p.body, 300),
           'image', case
                      when p.image_url <> '' then p.image_url
                      when p.reel_url <> '' and p.reel_type = 'image' then p.reel_url
                      when p.reel_url <> '' then p.reel_poster
                      else p.share_image
                    end,
           'image_w', case
                        when p.image_url <> '' then p.image_w
                        when p.reel_url = '' and p.share_image <> '' then 1200
                        else 0
                      end,
           'image_h', case
                        when p.image_url <> '' then p.image_h
                        when p.reel_url = '' and p.share_image <> '' then 630
                        else 0
                      end,
           'video', case when p.reel_url <> '' and p.reel_type = 'video' then p.reel_url else '' end,
           'reel', p.reel_url <> '')
    from public.posts p
   where p.id = p_post
     and p.visibility = 'public'
     -- Hidden by the admin, or a banned author: like any other stranger, the preview sees nothing.
     and public._post_visible(null, p);
$$;

revoke execute on function public._post_share_image_reset() from public, anon, authenticated;
revoke execute on function public.post_set_share_image(text, uuid, text) from public, anon, authenticated;
grant execute on function public.post_set_share_image(text, uuid, text) to anon, authenticated;
revoke execute on function public.post_share_card(uuid) from public, anon, authenticated;
grant execute on function public.post_share_card(uuid) to anon, authenticated;

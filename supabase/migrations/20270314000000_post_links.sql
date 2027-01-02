-- «خواطر» with a video from YouTube, TikTok, Facebook or Instagram: the post keeps its address only,
-- and the app plays it in the site's own player. Re-runnable.

alter table public.posts add column if not exists link_url text not null default '';
-- A link is enough by itself, like a photo.
alter table public.posts drop constraint if exists posts_body_or_image;
alter table public.posts add constraint posts_body_or_image
  check (char_length(body) <= 500 and (char_length(body) >= 1 or image_url <> '' or reel_url <> '' or link_url <> ''));

-- A page on one of the four sites, and nothing that could end up as another address.
create or replace function public._post_link_ok(p_url text)
returns boolean language sql immutable set search_path = public as $$
  select char_length(coalesce(p_url, '')) between 12 and 500
     and p_url ~ '^https://([a-z0-9-]+\.)*(youtube\.com|youtu\.be|tiktok\.com|facebook\.com|fb\.watch|instagram\.com)/[^[:space:]<>"''\\]+$';
$$;
revoke all on function public._post_link_ok(text) from public, anon, authenticated;

create or replace function public.post_create_link(
  p_phone text, p_link text, p_body text default '', p_visibility text default 'public',
  p_mood text default null, p_question uuid default null)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare
  v_body text := btrim(coalesce(p_body, ''));
  v_link text := btrim(coalesce(p_link, ''));
  v_p    public.posts;
begin
  if p_phone is null then
    raise exception 'انتهت الجلسة، سجّل الدخول مرة أخرى' using errcode = '28000';
  end if;
  perform public._require_me(p_phone);
  if not public._post_link_ok(v_link) then
    raise exception 'اللينك ده مش من يوتيوب أو تيك توك أو فيسبوك أو إنستجرام';
  end if;
  if char_length(v_body) > 500 then
    raise exception 'الخاطرة أطول من ٥٠٠ حرف';
  end if;
  if coalesce(p_visibility, '') not in ('public', 'followers', 'private') then
    raise exception 'اختار مين يشوفها';
  end if;
  -- Nothing is uploaded: it counts with the written ones.
  perform public._khawater_count(p_phone, 'text', true);
  insert into public.posts (author, body, mood, visibility, question_id, link_url)
  values (p_phone, v_body, public._post_mood(p_mood), p_visibility,
          (select q.id from public.daily_questions q where q.id = p_question), v_link)
  returning * into v_p;
  return public._post_card(p_phone, v_p);
end;
$$;
revoke all on function public.post_create_link(text, text, text, text, text, uuid) from public;

-- As before, plus the link.
CREATE OR REPLACE FUNCTION public._post_card(p_me text, p posts)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select jsonb_build_object(
    'id', p.id, 'body', p.body, 'bg', p.bg, 'mood', p.mood, 'visibility', p.visibility,
    'image', p.image_url, 'image_w', p.image_w, 'image_h', p.image_h,
    'reel', case when p.reel_url <> '' then jsonb_build_object(
              'url', p.reel_url, 'type', p.reel_type, 'poster', p.reel_poster) end,
    'link', p.link_url,
    'views', p.views,
    'live', p.live_stats,
    'shares', (select count(*) from public.post_shares s where s.post_id = p.id),
    'created_at', p.created_at, 'edited', p.edited_at is not null, 'mine', p.author = p_me,
    'hidden', p.hidden_at is not null,
    'goes_at', case when p.author = p_me then public._post_goes_at(p) end,
    'question', (select q.body from public.daily_questions q where q.id = p.question_id),
    'author', public._member_card(p_me, p.author)
              || jsonb_build_object('advertiser', exists (select 1 from public.ads a
                                                           where a.owner_phone = p.author)),
    'likes', (select count(*) from public.post_reactions r where r.post_id = p.id and r.kind = 'like'),
    'loves', (select count(*) from public.post_reactions r where r.post_id = p.id and r.kind = 'love'),
    'reads', (select count(*) from public.post_reads r where r.post_id = p.id),
    'comments', (select count(*) from public.post_comments c
                  where c.post_id = p.id and c.hidden_at is null
                    and public._comment_seen(p_me, c, p.author)
                    and not exists (select 1 from public.member_blocks b
                                     where (b.blocker = c.author and b.blocked = p_me)
                                        or (b.blocker = p_me and b.blocked = c.author))),
    'my_reaction', (select r.kind from public.post_reactions r where r.post_id = p.id and r.phone = p_me limit 1),
    'reaction_counts', coalesce((select jsonb_object_agg(x.kind, x.n) from (
                          select r.kind, count(*) as n from public.post_reactions r
                           where r.post_id = p.id group by r.kind) x), '{}'::jsonb),
    'liked', exists (select 1 from public.post_reactions r where r.post_id = p.id and r.phone = p_me and r.kind = 'like'),
    'loved', exists (select 1 from public.post_reactions r where r.post_id = p.id and r.phone = p_me and r.kind = 'love'),
    'read', exists (select 1 from public.post_reads r where r.post_id = p.id and r.phone = p_me),
    'reactors_count', (select count(distinct r.phone) from public.post_reactions r where r.post_id = p.id),
    'reactors', coalesce((select jsonb_agg(x.name) from (
                   select array_to_string((regexp_split_to_array(trim(m.name), '\s+'))[1:2], ' ') as name
                     from public.post_reactions r join public.members m on m.phone = r.phone
                    where r.post_id = p.id and r.phone <> p_me
                    group by m.phone, m.name
                    order by max(r.created_at) desc limit 2) x), '[]'::jsonb),
    'top_comment', (select jsonb_build_object(
                       'id', c.id, 'body', c.body,
                       'author', array_to_string((regexp_split_to_array(trim(m.name), '\s+'))[1:2], ' '),
                       'author_id', m.id, 'avatar', coalesce(m.avatar, ''))
                      from public.post_comments c join public.members m on m.phone = c.author
                     where c.post_id = p.id and c.parent_id is null and c.hidden_at is null
                       and not exists (select 1 from public.member_blocks b
                                        where (b.blocker = c.author and b.blocked = p_me)
                                           or (b.blocker = p_me and b.blocked = c.author))
                     order by (select count(*) from public.comment_likes l where l.comment_id = c.id) desc,
                              c.created_at
                     limit 1));
$function$;

-- As before, plus: the words of a post with a link may be empty.
CREATE OR REPLACE FUNCTION public.post_update(p_phone text, p_post uuid, p_body text, p_visibility text, p_bg text DEFAULT NULL::text, p_mood text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_body text := btrim(coalesce(p_body, ''));
  v_p    public.posts;
begin
  perform public._require_me(p_phone);
  select * into v_p from public.posts p where p.id = p_post and p.author = p_phone;
  if not found then
    raise exception 'الخاطرة دي مش متاحة';
  end if;
  if v_body = '' and v_p.image_url = '' and v_p.link_url = '' then
    raise exception 'اكتب حاجة الأول';
  end if;
  if char_length(v_body) > 500 then
    raise exception 'الخاطرة أطول من ٥٠٠ حرف';
  end if;
  if coalesce(p_visibility, '') not in ('public', 'followers', 'private') then
    raise exception 'اختار مين يشوفها';
  end if;
  update public.posts p
     set body = v_body,
         bg = case when p.image_url = '' and p.link_url = '' then public._post_bg(p_bg, v_body) end,
         mood = public._post_mood(p_mood),
         visibility = p_visibility,
         edited_at = case when p.body <> v_body then now() else p.edited_at end
   where p.id = p_post
  returning * into v_p;
  return public._post_card(p_phone, v_p);
end;
$function$;

-- As before, plus the link.
CREATE OR REPLACE FUNCTION public.admin_posts(p_filter text DEFAULT 'reported'::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not public.is_admin() then
    raise exception 'لا تملك صلاحية تنفيذ هذه العملية';
  end if;
  return jsonb_build_object(
    'posts', coalesce((
      select jsonb_agg(x order by x.reports desc, x.created_at desc) from (
        select p.id, p.body, p.bg, p.image_url as image, p.link_url as link, p.visibility, p.created_at,
               p.hidden_at is not null as hidden,
               p.pinned_at is not null as pinned,
               m.name as author, m.phone,
               (select count(*) from public.post_reports r where r.post_id = p.id) as reports,
               (select coalesce(jsonb_agg(distinct r.reason) filter (where r.reason <> ''), '[]'::jsonb)
                  from public.post_reports r where r.post_id = p.id) as reasons
          from public.posts p join public.members m on m.phone = p.author
         where p.visibility <> 'private'
           and case when p_filter = 'recent' then p.created_at > now() - interval '7 days'
                    when p_filter = 'hidden' then p.hidden_at is not null
                    when p_filter = 'pinned' then p.pinned_at is not null
                    else exists (select 1 from public.post_reports r where r.post_id = p.id) end
         order by p.created_at desc limit 100) x), '[]'::jsonb),
    'comments', coalesce((
      select jsonb_agg(x order by x.reports desc, x.created_at desc) from (
        select c.id, c.post_id, c.body, c.created_at, c.hidden_at is not null as hidden,
               m.name as author, m.phone,
               (select count(*) from public.post_reports r where r.comment_id = c.id) as reports
          from public.post_comments c join public.members m on m.phone = c.author
         where case when p_filter = 'hidden' then c.hidden_at is not null
                    when p_filter in ('recent', 'pinned') then false
                    else exists (select 1 from public.post_reports r where r.comment_id = c.id) end
         order by c.created_at desc limit 100) x), '[]'::jsonb));
end;
$function$;

grant execute on function public.post_create_link(text, text, text, text, text, uuid) to anon, authenticated;
notify pgrst, 'reload schema';

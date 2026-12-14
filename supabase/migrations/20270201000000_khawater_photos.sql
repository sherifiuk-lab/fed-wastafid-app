-- =====================================================================
-- «خواطر» with a photo (owner's request, 2026-12). Idempotent.
--
--   posts.image_url / image_w / image_h   one photo per post ('' = none, every older post).
--     The words become optional when there is a photo; a photo post has no colour card.
--     Published at once like any خاطرة; reports hide it as before (5 reports, admin).
--   request_post_photo()   a one-time .jpg path for any signed-in member (the same tickets
--     and R2 endpoint as ad files; 30 tickets a day per member, shared with ad files).
--   _post_image_ok()       the photo is a .jpg this member uploaded with a ticket.
--   post_create_v2()       post_create() + the photo.
--   post_update()          same arguments; keeps the photo and allows empty words with one.
--   _post_card()           also sends image / image_w / image_h (feed, detail, everything).
--   admin_posts()          also sends image, so the admin sees what was reported.
--
-- Nothing is renamed or removed (HANDOFF §0 rule 6): older apps keep calling post_create and
-- ignore the extra keys.
-- =====================================================================

alter table public.posts add column if not exists image_url text not null default '';
alter table public.posts add column if not exists image_w integer not null default 0;
alter table public.posts add column if not exists image_h integer not null default 0;

-- Words: up to 500 characters, at least one unless there is a photo.
-- The old rule (1 to 500 characters) goes, whatever its name.
do $$
declare
  c text;
begin
  for c in select conname from pg_constraint
            where conrelid = 'public.posts'::regclass and contype = 'c'
              and pg_get_constraintdef(oid) like '%char_length(body)%' loop
    execute format('alter table public.posts drop constraint %I', c);
  end loop;
end $$;
alter table public.posts add constraint posts_body_or_image
  check (char_length(body) <= 500 and (char_length(body) >= 1 or image_url <> ''));

-- A path the member may upload one photo to, valid for an hour.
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
       where t.phone = p_phone and t.created_at > now() - interval '1 day') >= 30 then
    raise exception 'وصلت للحد اليومي لرفع الصور، جرّب بكرة';
  end if;
  v_path := 'members/' || gen_random_uuid() || '.jpg';
  insert into public.ad_upload_tickets (path, phone) values (v_path, p_phone);
  delete from public.ad_upload_tickets where created_at < now() - interval '2 days';
  return v_path;
end;
$$;

-- The photo is a .jpg this member uploaded with a ticket (R2, or Supabase Storage in dev).
create or replace function public._post_image_ok(p_phone text, p_url text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(p_url, '') ~ '\.jpg$' and exists (
           select 1 from public.ad_upload_tickets t
            where t.phone = p_phone
              and t.path ~ '\.jpg$'
              and (p_url like '%/storage/v1/object/public/ads/' || t.path
                   or (public._media_base() <> ''
                       and t.uploaded_at is not null
                       and p_url = public._media_base() || '/' || t.path)));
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
  if (select count(*) from public.posts p
       where p.author = p_phone and p.created_at >= public._cairo_day_start()) >= 5 then
    raise exception 'كتبت ٥ خواطر النهارده، كمّل بكرة';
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

-- Same arguments as before. The photo stays; with one, the words may be empty and there is
-- no colour card.
create or replace function public.post_update(
  p_phone text, p_post uuid, p_body text, p_visibility text, p_bg text default null, p_mood text default null)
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
  select * into v_p from public.posts p where p.id = p_post and p.author = p_phone;
  if not found then
    raise exception 'الخاطرة دي مش متاحة';
  end if;
  if v_body = '' and v_p.image_url = '' then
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
         bg = case when p.image_url = '' then public._post_bg(p_bg, v_body) end,
         mood = public._post_mood(p_mood),
         visibility = p_visibility,
         edited_at = case when p.body <> v_body then now() else p.edited_at end
   where p.id = p_post
  returning * into v_p;
  return public._post_card(p_phone, v_p);
end;
$$;

create or replace function public._post_card(p_me text, p public.posts)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'id', p.id, 'body', p.body, 'bg', p.bg, 'mood', p.mood, 'visibility', p.visibility,
    'image', p.image_url, 'image_w', p.image_w, 'image_h', p.image_h,
    'created_at', p.created_at, 'edited', p.edited_at is not null, 'mine', p.author = p_me,
    'hidden', p.hidden_at is not null,
    'question', (select q.body from public.daily_questions q where q.id = p.question_id),
    'author', public._member_card(p_me, p.author)
              || jsonb_build_object('advertiser', exists (select 1 from public.ads a
                                                           where a.owner_phone = p.author)),
    'likes', (select count(*) from public.post_reactions r where r.post_id = p.id and r.kind = 'like'),
    'loves', (select count(*) from public.post_reactions r where r.post_id = p.id and r.kind = 'love'),
    'reads', (select count(*) from public.post_reads r where r.post_id = p.id),
    'comments', (select count(*) from public.post_comments c
                  where c.post_id = p.id and c.hidden_at is null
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
$$;

-- Admin: reported or recent posts and comments (never «ليّا بس» posts), now with the photo.
create or replace function public.admin_posts(p_filter text default 'reported')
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
  return jsonb_build_object(
    'posts', coalesce((
      select jsonb_agg(x order by x.reports desc, x.created_at desc) from (
        select p.id, p.body, p.bg, p.image_url as image, p.visibility, p.created_at,
               p.hidden_at is not null as hidden,
               m.name as author, m.phone,
               (select count(*) from public.post_reports r where r.post_id = p.id) as reports,
               (select coalesce(jsonb_agg(distinct r.reason) filter (where r.reason <> ''), '[]'::jsonb)
                  from public.post_reports r where r.post_id = p.id) as reasons
          from public.posts p join public.members m on m.phone = p.author
         where p.visibility <> 'private'
           and case when p_filter = 'recent' then p.created_at > now() - interval '7 days'
                    when p_filter = 'hidden' then p.hidden_at is not null
                    else exists (select 1 from public.post_reports r where r.post_id = p.id) end
         order by p.created_at desc limit 100) x), '[]'::jsonb),
    'comments', coalesce((
      select jsonb_agg(x order by x.reports desc, x.created_at desc) from (
        select c.id, c.post_id, c.body, c.created_at, c.hidden_at is not null as hidden,
               m.name as author, m.phone,
               (select count(*) from public.post_reports r where r.comment_id = c.id) as reports
          from public.post_comments c join public.members m on m.phone = c.author
         where case when p_filter = 'hidden' then c.hidden_at is not null
                    when p_filter = 'recent' then false
                    else exists (select 1 from public.post_reports r where r.comment_id = c.id) end
         order by c.created_at desc limit 100) x), '[]'::jsonb));
end;
$$;

revoke execute on function
  public._post_image_ok(text, text),
  public._post_card(text, public.posts),
  public.request_post_photo(text),
  public.post_create_v2(text, text, text, text, text, uuid, text, integer, integer),
  public.post_update(text, uuid, text, text, text, text),
  public.admin_posts(text)
from public, anon, authenticated;

grant execute on function
  public.request_post_photo(text),
  public.post_create_v2(text, text, text, text, text, uuid, text, integer, integer),
  public.post_update(text, uuid, text, text, text, text)
to anon, authenticated;

grant execute on function public.admin_posts(text) to authenticated;

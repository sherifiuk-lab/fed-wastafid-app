-- =====================================================================
-- «خواطر»: a private reply (owner's request, 2026-12). Idempotent.
--
--   post_comments.private_to   the member a «رد خاص» is for (null = everyone who sees the
--     post). Seen only by its writer, that member and the post's writer.
--   _comment_seen()            that rule, for the thread and the comment count.
--   post_comment_v2()          post_comment() + p_private: reply privately to the comment
--     p_parent (a reply or a top comment). Notifies only the two who may see it.
--   post_detail(), _post_card()  same arguments; hide private replies from everyone else and
--     send 'private' on each comment.
--
-- Sharing a post is a link only (no database change). Nothing is renamed or removed (HANDOFF
-- §0 rule 6): older apps keep calling post_comment and never see private replies not for them.
-- =====================================================================

alter table public.post_comments add column if not exists private_to text;

create or replace function public._comment_seen(p_me text, c public.post_comments, p_post_author text)
returns boolean
language sql
immutable
set search_path = public
as $$
  select c.private_to is null or p_me in (c.author, c.private_to, p_post_author);
$$;

create or replace function public.post_comment_v2(
  p_phone text, p_post uuid, p_body text, p_parent uuid default null, p_private boolean default false)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_p      public.posts;
  v_body   text := btrim(coalesce(p_body, ''));
  v_to     public.post_comments;
  v_id     uuid;
  v_name   text;
begin
  if not coalesce(p_private, false) then
    return public.post_comment(p_phone, p_post, p_body, p_parent);
  end if;
  if p_phone is null then
    raise exception 'انتهت الجلسة، سجّل الدخول مرة أخرى' using errcode = '28000';
  end if;
  perform public._require_me(p_phone);
  v_p := public._visible_post(p_phone, p_post);
  if v_body = '' then
    raise exception 'اكتب تعليق الأول';
  end if;
  if char_length(v_body) > 300 then
    raise exception 'التعليق أطول من ٣٠٠ حرف';
  end if;
  if (select count(*) from public.post_comments c
       where c.author = p_phone and c.created_at >= public._cairo_day_start()) >= 30 then
    raise exception 'علّقت كتير النهارده، كمّل بكرة';
  end if;
  select * into v_to from public.post_comments c
   where c.id = p_parent and c.post_id = p_post and c.hidden_at is null
     and public._comment_seen(p_phone, c, v_p.author);
  if not found then
    raise exception 'التعليق ده مش موجود';
  end if;
  if v_to.author = p_phone then
    raise exception 'مينفعش ترد ردّ خاص على نفسك';
  end if;
  insert into public.post_comments (post_id, parent_id, author, body, private_to)
  values (p_post, coalesce(v_to.parent_id, v_to.id), p_phone, v_body, v_to.author)
  returning id into v_id;

  v_name := public._short_name(p_phone);
  perform public._notify(v_to.author, 'system', 'رد خاص من ' || v_name || ' 🔒', '«' || left(v_body, 80) || '»',
    jsonb_build_object('post', p_post, 'comment', v_id, 'route', '/khawater/' || p_post::text), true);
  if v_p.author <> p_phone and v_p.author <> v_to.author then
    perform public._notify(v_p.author, 'system', 'رد خاص من ' || v_name || ' 🔒', '«' || left(v_body, 80) || '»',
      jsonb_build_object('post', p_post, 'comment', v_id, 'route', '/khawater/' || p_post::text), true);
  end if;
  return public.post_detail(p_phone, p_post);
end;
$$;

create or replace function public.post_detail(p_phone text, p_post uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_p public.posts;
begin
  perform public._require_me(p_phone);
  v_p := public._visible_post(p_phone, p_post);
  return public._post_card(p_phone, v_p) || jsonb_build_object(
    'thread', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', c.id, 'parent_id', c.parent_id, 'body', c.body, 'created_at', c.created_at,
               'author', public._member_card(p_phone, c.author),
               'is_author', c.author = v_p.author,
               'mine', c.author = p_phone,
               'can_delete', c.author = p_phone or v_p.author = p_phone,
               'edited', c.edited_at is not null,
               'private', c.private_to is not null,
               'likes', (select count(*) from public.comment_likes l where l.comment_id = c.id),
               'liked', exists (select 1 from public.comment_likes l where l.comment_id = c.id and l.phone = p_phone),
               'my_reaction', (select l.kind from public.comment_likes l where l.comment_id = c.id and l.phone = p_phone),
               'kinds', coalesce((select jsonb_agg(x.kind order by x.n desc, x.kind) from (
                          select l.kind, count(*) as n from public.comment_likes l
                           where l.comment_id = c.id group by l.kind) x), '[]'::jsonb))
             order by c.created_at)
        from public.post_comments c
       where c.post_id = p_post and c.hidden_at is null
         and public._comment_seen(p_phone, c, v_p.author)
         and not exists (select 1 from public.member_blocks b
                          where (b.blocker = c.author and b.blocked = p_phone)
                             or (b.blocker = p_phone and b.blocked = c.author))
         and (c.parent_id is null or exists (select 1 from public.post_comments pc
                                              where pc.id = c.parent_id and pc.hidden_at is null))), '[]'::jsonb));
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
$$;

revoke execute on function
  public._comment_seen(text, public.post_comments, text),
  public._post_card(text, public.posts),
  public.post_comment_v2(text, uuid, text, uuid, boolean),
  public.post_detail(text, uuid)
from public, anon, authenticated;

grant execute on function
  public.post_comment_v2(text, uuid, text, uuid, boolean),
  public.post_detail(text, uuid)
to anon, authenticated;

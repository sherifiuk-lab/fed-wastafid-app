-- =====================================================================
-- «خواطر»: views («شاهدها») instead of reads on the stats line (owner's request, 2026-12).
-- Idempotent.
--
--   posts.views        every time the post comes into view on a member's screen, again and
--     again (the writer's own views do not count).
--   post_views_add()   the app sends what it counted about once a minute: {"<post id>": n};
--     at most 50 posts and 10 views each per call, 10 calls a minute per network. Answers
--     each post's new total.
--   _post_card()       same arguments; also sends 'views'.
--
-- Nothing is renamed or removed (HANDOFF §0 rule 6): «قرأت» and its list stay as they are.
-- =====================================================================

alter table public.posts add column if not exists views bigint not null default 0;

create or replace function public.post_views_add(p_phone text, p_views jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_out jsonb := '{}'::jsonb;
  v_key text;
  v_n   integer;
  v_p   public.posts;
begin
  if p_phone is null then
    raise exception 'انتهت الجلسة، سجّل الدخول مرة أخرى' using errcode = '28000';
  end if;
  perform public._require_me(p_phone);
  if jsonb_typeof(p_views) is distinct from 'object' or not public._rate_ok('post_views', 10) then
    return v_out;
  end if;
  for v_key, v_n in
    select e.key, least(greatest(coalesce((case when jsonb_typeof(e.value) = 'number'
                                                then e.value::text end)::numeric, 0), 0), 10)::integer
      from jsonb_each(p_views) e
     where e.key ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
     limit 50
  loop
    select * into v_p from public.posts p where p.id = v_key::uuid and p.hidden_at is null;
    continue when not found or not public._post_visible(p_phone, v_p);
    if v_n > 0 and v_p.author <> p_phone then
      update public.posts p set views = p.views + v_n where p.id = v_p.id
      returning * into v_p;
    end if;
    v_out := v_out || jsonb_build_object(v_key, v_p.views);
  end loop;
  return v_out;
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
    'views', p.views,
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
  public._post_card(text, public.posts),
  public.post_views_add(text, jsonb)
from public, anon, authenticated;

grant execute on function public.post_views_add(text, jsonb) to anon, authenticated;

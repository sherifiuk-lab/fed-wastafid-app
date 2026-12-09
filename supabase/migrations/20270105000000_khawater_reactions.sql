-- =====================================================================
-- Migration 37: «خواطر» reactions like the big social apps.
--   Six reactions (👍 ❤️ 😂 😮 😢 🙏), one per member per post: a new one replaces the old one.
--   Comments get the same six reactions (comment_likes.kind), can be edited (edited_at), and
--   comment_react() / comment_update() are new; comment_like() keeps working (👍).
--   _post_card() adds my_reaction and reaction_counts; post_detail() adds each comment's
--   my_reaction, kinds and edited. post_react() keeps its arguments.
-- Re-runnable; nothing is renamed or removed (HANDOFF §0 rule 6).
-- =====================================================================

-- One reaction per member and post: keep the newest if someone had two.
delete from public.post_reactions r
 using public.post_reactions n
 where n.post_id = r.post_id and n.phone = r.phone
   and (n.created_at, n.kind) > (r.created_at, r.kind);
create unique index if not exists post_reactions_one_idx on public.post_reactions (post_id, phone);
alter table public.post_reactions drop constraint if exists post_reactions_kind_check;
alter table public.post_reactions add constraint post_reactions_kind_check
  check (kind in ('like', 'love', 'haha', 'wow', 'sad', 'pray'));

alter table public.comment_likes add column if not exists kind text not null default 'like';
alter table public.comment_likes drop constraint if exists comment_likes_kind_check;
alter table public.comment_likes add constraint comment_likes_kind_check
  check (kind in ('like', 'love', 'haha', 'wow', 'sad', 'pray'));
alter table public.post_comments add column if not exists edited_at timestamptz;

create or replace function public._reaction_emoji(p_kind text)
returns text
language sql
immutable
set search_path = public
as $$
  select case p_kind when 'love' then '❤️' when 'haha' then '😂' when 'wow' then '😮'
                     when 'sad' then '😢' when 'pray' then '🙏' else '👍' end;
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


create or replace function public.post_react(p_phone text, p_post uuid, p_kind text, p_on boolean default true)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_p    public.posts;
  v_n    integer;
  v_last text;
  v_id   uuid;
  v_title text;
  v_first boolean;
begin
  perform public._require_me(p_phone);
  v_p := public._visible_post(p_phone, p_post);
  if coalesce(p_kind, '') not in ('like', 'love', 'haha', 'wow', 'sad', 'pray') then
    raise exception 'نوع التفاعل مش معروف';
  end if;
  -- One reaction per member, like the big social apps: a new one replaces the old one.
  if not coalesce(p_on, true) then
    delete from public.post_reactions r where r.post_id = p_post and r.phone = p_phone;
    return public._post_card(p_phone, v_p);
  end if;
  v_first := not exists (select 1 from public.post_reactions r where r.post_id = p_post and r.phone = p_phone);
  delete from public.post_reactions r where r.post_id = p_post and r.phone = p_phone and r.kind <> p_kind;
  insert into public.post_reactions (post_id, phone, kind) values (p_post, p_phone, p_kind)
  on conflict do nothing;
  if v_first and v_p.author <> p_phone then
    -- One unread notice per post, updated as more people react.
    select count(distinct r.phone) into v_n from public.post_reactions r
     where r.post_id = p_post and r.phone <> v_p.author;
    v_last := public._short_name(p_phone);
    v_title := 'إعجاب من ' || v_last
               || case when v_n = 2 then ' وواحد كمان'
                       when v_n > 2 then ' و' || (v_n - 1)::text || ' كمان' else '' end
               || ' ' || public._reaction_emoji(p_kind);
    update public.user_notifications n
       set title = v_title, created_at = now()
     where n.id = (select u.id from public.user_notifications u
                    where u.phone = v_p.author and u.read_at is null
                      and u.data ->> 'post' = p_post::text and u.data ? 'reactions'
                    order by u.created_at desc limit 1)
    returning n.id into v_id;
    if v_id is null then
      perform public._notify(v_p.author, 'system', v_title, '«' || left(v_p.body, 70) || '»',
        jsonb_build_object('post', p_post, 'reactions', true, 'route', '/khawater/' || p_post::text),
        true);
    end if;
  end if;
  return public._post_card(p_phone, v_p);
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
               'likes', (select count(*) from public.comment_likes l where l.comment_id = c.id),
               'liked', exists (select 1 from public.comment_likes l where l.comment_id = c.id and l.phone = p_phone),
               'my_reaction', (select l.kind from public.comment_likes l where l.comment_id = c.id and l.phone = p_phone),
               'kinds', coalesce((select jsonb_agg(x.kind order by x.n desc, x.kind) from (
                          select l.kind, count(*) as n from public.comment_likes l
                           where l.comment_id = c.id group by l.kind) x), '[]'::jsonb))
             order by c.created_at)
        from public.post_comments c
       where c.post_id = p_post and c.hidden_at is null
         and not exists (select 1 from public.member_blocks b
                          where (b.blocker = c.author and b.blocked = p_phone)
                             or (b.blocker = p_phone and b.blocked = c.author))
         and (c.parent_id is null or exists (select 1 from public.post_comments pc
                                              where pc.id = c.parent_id and pc.hidden_at is null))), '[]'::jsonb));
end;
$$;


create or replace function public.comment_react(p_phone text, p_comment uuid, p_kind text, p_on boolean default true)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_c public.post_comments;
begin
  perform public._require_me(p_phone);
  if coalesce(p_kind, '') not in ('like', 'love', 'haha', 'wow', 'sad', 'pray') then
    raise exception 'نوع التفاعل مش معروف';
  end if;
  select * into v_c from public.post_comments c where c.id = p_comment and c.hidden_at is null;
  if not found then
    raise exception 'التعليق ده مش موجود';
  end if;
  perform public._visible_post(p_phone, v_c.post_id);
  if coalesce(p_on, true) then
    insert into public.comment_likes (comment_id, phone, kind) values (p_comment, p_phone, p_kind)
    on conflict (comment_id, phone) do update set kind = excluded.kind, created_at = now();
  else
    delete from public.comment_likes l where l.comment_id = p_comment and l.phone = p_phone;
  end if;
  return jsonb_build_object(
    'likes', (select count(*) from public.comment_likes l where l.comment_id = p_comment),
    'my_reaction', (select l.kind from public.comment_likes l where l.comment_id = p_comment and l.phone = p_phone));
end;
$$;

create or replace function public.comment_update(p_phone text, p_comment uuid, p_body text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_body text := btrim(coalesce(p_body, ''));
  v_c    public.post_comments;
begin
  perform public._require_me(p_phone);
  if v_body = '' then
    raise exception 'اكتب تعليق الأول';
  end if;
  if char_length(v_body) > 300 then
    raise exception 'التعليق أطول من ٣٠٠ حرف';
  end if;
  update public.post_comments c set body = v_body, edited_at = now()
   where c.id = p_comment and c.author = p_phone
  returning * into v_c;
  if v_c.id is null then
    raise exception 'التعليق ده مش موجود';
  end if;
  return public.post_detail(p_phone, v_c.post_id);
end;
$$;

revoke execute on function public._reaction_emoji(text) from public, anon, authenticated;
revoke execute on function public.comment_react(text, uuid, text, boolean) from public, anon, authenticated;
grant execute on function public.comment_react(text, uuid, text, boolean) to anon, authenticated;
revoke execute on function public.comment_update(text, uuid, text) from public, anon, authenticated;
grant execute on function public.comment_update(text, uuid, text) to anon, authenticated;

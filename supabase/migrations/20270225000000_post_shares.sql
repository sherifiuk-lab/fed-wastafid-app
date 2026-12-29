-- «مشاركة» gets a number: how many members shared each «خاطرة».
--   post_shares          one row per member and post, whether or not sharing pays points
--   post_share_award()   same arguments; also records the share and answers with 'shares'
--   _post_card()         same arguments; also sends 'shares'
-- Shares made before this are filled in from khawater_awards. Re-runnable.

create table if not exists public.post_shares (
  post_id    uuid        not null references public.posts (id) on delete cascade,
  phone      text        not null,
  created_at timestamptz not null default now(),
  primary key (post_id, phone)
);
alter table public.post_shares enable row level security;
drop policy if exists "post_shares: admin all" on public.post_shares;
create policy "post_shares: admin all" on public.post_shares
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

insert into public.post_shares (post_id, phone, created_at)
select a.item_id, a.phone, a.created_at
  from public.khawater_awards a join public.posts p on p.id = a.item_id
 where a.kind = 'post_share'
on conflict do nothing;

create or replace function public.post_share_award(p_phone text, p_post uuid)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_pts integer;
begin
  perform public._require_me(p_phone);
  if p_phone is null then
    raise exception 'انتهت الجلسة، سجّل الدخول مرة أخرى' using errcode = '28000';
  end if;
  if not exists (select 1 from public.posts p
                  where p.id = p_post and p.visibility = 'public' and p.hidden_at is null) then
    return jsonb_build_object('awarded', 0, 'on', public._points_on('post_share'));
  end if;
  insert into public.post_shares (post_id, phone) values (p_post, p_phone) on conflict do nothing;
  v_pts := public._khawater_award(p_phone, 'post_share', p_post);
  return jsonb_build_object('awarded', v_pts, 'on', public._points_on('post_share'),
                            'shares', (select count(*) from public.post_shares s where s.post_id = p_post));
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
    'reel', case when p.reel_url <> '' then jsonb_build_object(
              'url', p.reel_url, 'type', p.reel_type, 'poster', p.reel_poster) end,
    'views', p.views,
    'shares', (select count(*) from public.post_shares s where s.post_id = p.id),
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

revoke execute on function public._post_card(text, public.posts) from public, anon, authenticated;
grant execute on function public.post_share_award(text, uuid) to anon, authenticated;
notify pgrst, 'reload schema';

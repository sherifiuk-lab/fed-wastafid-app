-- Faces strip: «خواطر» show next to who is online, not only when fewer than 3 are (12 Dec 2026).
-- The owner saw 8 online and no خواطر at all: home_faces returned the online members alone
-- whenever 3 or more were online. Now it always returns both:
--   * up to 12 members online now, then
--   * up to 50 from «خواطر» of the last 7 days (admin's خاطرة, other authors, commenters,
--     reactors, one face per member), from the newest 300 visible posts.
--   * A member who is online and wrote a خاطرة shows once, with the خاطرة ring, and
--     'online': true so the app still draws the green dot.
-- Re-runnable.

create or replace function public.home_faces(p_phone text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_admin  text := coalesce((select s.value #>> '{}' from public.settings s where s.key = 'admin_phone'), '');
  v_online jsonb;
  v_out    jsonb;
begin
  -- Members only (_require_me lets a null phone through).
  if p_phone is null then
    return '[]'::jsonb;
  end if;
  perform public._require_me(p_phone);

  -- Members using the app now (already empty for a viewer who hides it).
  select coalesce(jsonb_agg(f order by f ->> 'name'), '[]'::jsonb)
    into v_online
    from (select jsonb_build_object(
                   'kind', 'online', 'id', m.id,
                   'name', array_to_string((regexp_split_to_array(trim(m.name), '\s+'))[1:1], ' '),
                   'avatar', coalesce(m.avatar, ''), 'post', null) as f
            from public.members m
           where m.id::text in (select jsonb_array_elements_text(public._online_member_ids(p_phone)))
             and m.phone <> p_phone
             and not exists (select 1 from public.member_blocks b
                              where (b.blocker = m.phone and b.blocked = p_phone)
                                 or (b.blocker = p_phone and b.blocked = m.phone))
           limit 12) o;

  with recent as (
    select p.* from public.posts p
     where p.created_at >= now() - interval '7 days'
       and public._post_visible(p_phone, p)
     order by p.created_at desc
     limit 300
  ), people as (
    -- rank: 1 admin's خاطرة, 2 authors, 3 commenters, 4 reactors; newest first within a rank.
    select case when r.author = v_admin then 1 else 2 end as rank, r.author as phone,
           r.id as post, r.created_at as at
      from recent r
    union all
    select 3, c.author, null, c.created_at
      from public.post_comments c join recent r on r.id = c.post_id
     where c.hidden_at is null
    union all
    select 4, x.phone, null, x.created_at
      from public.post_reactions x join recent r on r.id = x.post_id
  ), best as (
    select distinct on (pe.phone) pe.*
      from people pe
     where pe.phone <> p_phone
     order by pe.phone, pe.rank, pe.at desc
  )
  select coalesce(jsonb_agg(f order by rk, at desc), '[]'::jsonb)
    into v_out
    from (select b.rank as rk, b.at,
                 jsonb_build_object(
                   'kind', case b.rank when 1 then 'admin' when 2 then 'author'
                                       when 3 then 'comment' else 'react' end,
                   'id', m.id,
                   'name', array_to_string((regexp_split_to_array(trim(m.name), '\s+'))[1:1], ' '),
                   'avatar', coalesce(m.avatar, ''), 'post', b.post,
                   'online', v_online @> jsonb_build_array(jsonb_build_object('id', m.id))) as f
            from best b
            join public.members m on m.phone = b.phone
           where (m.banned_until is null or m.banned_until <= now())
             and not exists (select 1 from public.member_blocks bl
                              where (bl.blocker = m.phone and bl.blocked = p_phone)
                                 or (bl.blocker = p_phone and bl.blocked = m.phone))
             and (b.rank <= 2 or not (v_online @> jsonb_build_array(jsonb_build_object('id', m.id))))
           order by b.rank, b.at desc
           limit 50) k;

  -- An online member who wrote a خاطرة shows once, in the خواطر part (with the green dot).
  select coalesce(jsonb_agg(o order by o ->> 'name'), '[]'::jsonb)
    into v_online
    from jsonb_array_elements(v_online) o
   where not exists (select 1 from jsonb_array_elements(v_out) k
                      where k ->> 'id' = o ->> 'id' and k ->> 'post' is not null);

  return v_online || v_out;
end;
$$;

revoke execute on function public.home_faces(text) from public, anon, authenticated;
grant execute on function public.home_faces(text) to anon, authenticated;

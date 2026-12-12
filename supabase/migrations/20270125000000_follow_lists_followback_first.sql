-- =====================================================================
-- Migration 55: on another member's «متابعين» / «بيتابعهم» lists, the people
-- I can act on come first:
--   1. people who follow me and I haven't followed back («رد المتابعة»),
--   2. then everyone else I don't follow yet,
--   3. then people I already follow, and me last.
-- Newest follows first inside each group, as before. Only the ORDER BY changes;
-- same arguments, same output, same rules. Both checks hit member_follows_pkey.
-- Undo: /mnt/project-files/backups/fed-prod-before-follow-lists-order.sql
-- =====================================================================

create or replace function public.member_follow_list(
  p_phone  text,
  p_target uuid,
  p_kind   text,
  p_offset integer default 0)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_t     public.members;
  v_limit constant integer := 50;
  v_rows  jsonb;
begin
  perform public._require_me(p_phone);
  if p_kind is null or p_kind not in ('followers', 'following') then
    raise exception 'القائمة دي مش موجودة';
  end if;
  select * into v_t from public.members m where m.id = p_target;
  if not found or v_t.pin_hash is null
     or (v_t.banned_until is not null and v_t.banned_until > now() and v_t.phone <> p_phone)
     or exists (select 1 from public.member_blocks b
                 where (b.blocker = v_t.phone and b.blocked = p_phone)
                    or (b.blocker = p_phone and b.blocked = v_t.phone)) then
    raise exception 'العضو ده مش متاح';
  end if;

  with people as (
    select m.phone, m.id, f.created_at,
           exists (select 1 from public.member_follows x
                    where x.follower = p_phone and x.followee = m.phone) as i_follow,
           exists (select 1 from public.member_follows x
                    where x.follower = m.phone and x.followee = p_phone) as follows_me
      from public.member_follows f
      join public.members m
        on m.phone = case when p_kind = 'followers' then f.follower else f.followee end
     where (case when p_kind = 'followers' then f.followee else f.follower end) = v_t.phone
       and m.pin_hash is not null
       and (m.banned_until is null or m.banned_until < now())
       and not exists (select 1 from public.member_blocks b
                        where (b.blocker = p_phone and b.blocked = m.phone)
                           or (b.blocker = m.phone and b.blocked = p_phone))
  ), page as (
    select p.phone,
           row_number() over (
             order by (p.phone = p_phone),
                      p.i_follow,
                      p.follows_me desc,
                      p.created_at desc, p.id) as n
      from people p
     order by n
     offset greatest(coalesce(p_offset, 0), 0)
     limit v_limit + 1
  )
  select coalesce(jsonb_agg(public._member_card(p_phone, pg.phone)
                            || jsonb_build_object('me', pg.phone = p_phone) order by pg.n), '[]'::jsonb)
    into v_rows
    from page pg;

  return jsonb_build_object(
    'items', coalesce((select jsonb_agg(e order by i)
                         from jsonb_array_elements(v_rows) with ordinality as a(e, i)
                        where i <= v_limit), '[]'::jsonb),
    'more', jsonb_array_length(v_rows) > v_limit);
end;
$$;

revoke execute on function public.member_follow_list(text, uuid, text, integer) from public, anon, authenticated;
grant execute on function public.member_follow_list(text, uuid, text, integer) to anon, authenticated;

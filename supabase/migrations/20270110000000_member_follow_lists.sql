-- =====================================================================
-- Migration 42: another member's «متابعين» and «بيتابعهم» lists.
--   On a member's page, tapping the followers / following count opens the list,
--   each with a follow button, so members find each other and grow their network.
--   Same rules as member_profile(): registered members only, no phone numbers,
--   banned members hidden, and nobody on either side of a block shows up.
--   Order: me first, then people I already follow, then the newest follows.
--   50 per page; «more» says whether there is a next page.
-- Re-runnable; adds one function, changes nothing else (HANDOFF §0 rule 6).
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
    select m.phone, m.id, f.created_at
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
             order by (p.phone = p_phone) desc,
                      exists (select 1 from public.member_follows x
                               where x.follower = p_phone and x.followee = p.phone) desc,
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

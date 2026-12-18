-- «خواطر» points (a post, a comment, a share) turn into money like the other activity points.
create or replace function public._convertible_points(p_phone text)
returns integer
language sql
stable
security definer
set search_path = public
as $$
  select greatest(0, least(
    (select m.points from public.members m where m.phone = p_phone),
    coalesce((select sum(l.delta) from public.points_ledger l
               where l.phone = p_phone and l.delta > 0
                 and l.reason in ('presence', 'checkin', 'link_open', 'contacts', 'share', 'referral',
                                  'post', 'comment', 'post_share')), 0)
    - coalesce((select -sum(l.delta) from public.points_ledger l
                 where l.phone = p_phone and l.reason = 'cashout'), 0)))::integer;
$$;
revoke execute on function public._convertible_points(text) from public, anon, authenticated;

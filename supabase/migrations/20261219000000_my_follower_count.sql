-- =====================================================================
-- Migration 20: the advertiser sees how many members follow them.
--   my_follower_count(p_phone): a number only, never names.
-- Re-runnable; nothing is renamed or removed (HANDOFF §0 rule 6).
-- =====================================================================

create or replace function public.my_follower_count(p_phone text)
returns integer
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  perform public._require_me(p_phone);
  return (select count(*)::int from public.follows f where f.advertiser_phone = p_phone);
end;
$$;

revoke execute on function public.my_follower_count(text) from public, anon, authenticated;
grant execute on function public.my_follower_count(text) to anon, authenticated;

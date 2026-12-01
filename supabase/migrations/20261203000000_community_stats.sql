-- =====================================================================
-- Community numbers on the home page: «999 عضو · 855 مسجل · 1.2k زائر».
-- Idempotent. A new read-only RPC; no existing function changes.
--
--   members     every number in the community (registered + sent to the admin)
--   registered  members who made an account (have a PIN)
--   visitors    distinct devices that opened any member's link
-- Counts only: no names or numbers leave the database.
-- =====================================================================

create or replace function public.community_stats()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'members',    (select count(*) from public.members),
    'registered', (select count(*) from public.members m where m.pin_hash is not null),
    'visitors',   (select count(distinct o.device_id) from public.ad_opens o));
$$;

revoke execute on function public.community_stats() from public, anon, authenticated;
grant execute on function public.community_stats() to anon, authenticated;

-- =====================================================================
-- Migration 23: an optional «المركز أو المدينة أو الحي» on the member.
--   members.area (free text, nothing uses it for now) and set_my_area(p_phone, p_area).
-- Re-runnable; nothing is renamed or removed (HANDOFF §0 rule 6).
-- =====================================================================

alter table public.members add column if not exists area text not null default '';

create or replace function public.set_my_area(p_phone text, p_area text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public._require_me(p_phone);
  update public.members set area = left(trim(coalesce(p_area, '')), 80) where phone = p_phone;
end;
$$;

revoke execute on function public.set_my_area(text, text) from public, anon, authenticated;
grant execute on function public.set_my_area(text, text) to anon, authenticated;

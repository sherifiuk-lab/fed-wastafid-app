-- =====================================================================
-- Migration 22: the admin's advertisers list.
--   admin_advertisers(p_search, p_offset, p_limit): the members who may advertise, with their
--   numbers (ads, views, followers, coupons, prizes). Admin only. Re-runnable.
-- =====================================================================

create or replace function public.admin_advertisers(
  p_search text default '', p_offset integer default 0, p_limit integer default 50)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_q text := nullif(trim(coalesce(p_search, '')), '');
begin
  if not public.is_admin() then
    raise exception 'لا تملك صلاحية تنفيذ هذه العملية';
  end if;
  return jsonb_build_object(
    'total', (select count(*) from public.members m
               where m.can_advertise and m.pin_hash is not null
                 and (v_q is null or m.name ilike '%' || v_q || '%' or m.phone like '%' || v_q || '%')),
    'rows', coalesce((
      select jsonb_agg(p.row order by p.views desc, p.name)
        from (select m.name, coalesce(v.views, 0) as views,
                     jsonb_build_object(
                       'id', m.id, 'name', m.name, 'phone', m.phone, 'avatar', m.avatar,
                       'governorate', m.governorate, 'registered_at', m.registered_at,
                       'points', m.points, 'invited_by', m.invited_by,
                       'banned_until', case when m.banned_until > now() then m.banned_until end,
                       'ban_reason', m.ban_reason,
                       'ads_total', (select count(*) from public.ads a where a.owner_phone = m.phone),
                       'ads_published', (select count(*) from public.ads a
                                          where a.owner_phone = m.phone and a.status = 'published'
                                            and (a.expires_at is null or a.expires_at > now())),
                       'ads_pending', (select count(*) from public.ads a
                                        where a.owner_phone = m.phone and a.status = 'pending'),
                       'views', coalesce(v.views, 0),
                       'followers', (select count(*) from public.follows f where f.advertiser_phone = m.phone),
                       'coupons', (select count(*) from public.coupons c where c.owner_phone = m.phone),
                       'rewards', (select count(*) from public.rewards w where w.owner_phone = m.phone)
                     ) as row
                from public.members m
                left join lateral (select sum(s.views)::bigint as views
                                     from public.ads a join public.ad_stats s on s.ad_id = a.id
                                    where a.owner_phone = m.phone) v on true
               where m.can_advertise and m.pin_hash is not null
                 and (v_q is null or m.name ilike '%' || v_q || '%' or m.phone like '%' || v_q || '%')
               order by coalesce(v.views, 0) desc, m.name
              offset greatest(0, p_offset)
               limit least(greatest(1, p_limit), 200)) p), '[]'::jsonb));
end;
$$;

revoke execute on function public.admin_advertisers(text, integer, integer) from public, anon;
grant execute on function public.admin_advertisers(text, integer, integer) to authenticated;

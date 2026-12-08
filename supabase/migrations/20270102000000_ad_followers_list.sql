-- =====================================================================
-- Migration 34: the advertiser sees WHO follows them («متابعين الإعلانات»).
--   my_ad_followers(p_phone): total, new in the last 7 days, a count per governorate,
--   and the followers (two names, photo, governorate, since when).
--   Same privacy as the member cards: members.id only, never a phone number.
--   Banned or not-yet-registered members are left out. Only your own followers are returned.
-- Re-runnable; nothing is renamed or removed (HANDOFF §0 rule 6).
-- =====================================================================

create or replace function public.my_ad_followers(p_phone text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  perform public._require_me(p_phone);
  return (
    with f as (
      select m.id,
             array_to_string((regexp_split_to_array(trim(m.name), '\s+'))[1:2], ' ') as name,
             coalesce(m.avatar, '') as avatar,
             coalesce(nullif(trim(m.governorate), ''), '') as governorate,
             x.created_at as since
        from public.follows x
        join public.members m on m.phone = x.follower_phone
       where x.advertiser_phone = p_phone
         and m.pin_hash is not null
         and (m.banned_until is null or m.banned_until <= now())
    )
    select jsonb_build_object(
      'total', (select count(*) from f),
      'new_week', (select count(*) from f where since > now() - interval '7 days'),
      'by_governorate', coalesce((
        select jsonb_agg(jsonb_build_object('name', g.gov, 'count', g.n) order by g.n desc, g.gov)
          from (select governorate as gov, count(*) as n from f where governorate <> ''
                 group by governorate) g), '[]'::jsonb),
      'followers', coalesce((
        select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'avatar', avatar,
                                            'governorate', governorate, 'since', since)
                         order by since desc)
          from (select * from f order by since desc limit 500) l), '[]'::jsonb));
  end;
$$;

revoke execute on function public.my_ad_followers(text) from public, anon, authenticated;
grant execute on function public.my_ad_followers(text) to anon, authenticated;

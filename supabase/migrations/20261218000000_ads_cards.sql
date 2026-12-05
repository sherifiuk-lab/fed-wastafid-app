-- =====================================================================
-- Migration 19: ad cards in «إعلاناتي» and on the advertiser's page.
--   my_ads_v3(): the owner's ads (as my_ads_v2) + the prize and coupon linked to each ad.
--   advertiser_profile_v3(): the public page (as v2) + the same links on each of its ads.
-- Nothing is renamed or removed (HANDOFF §0 rule 6).
-- =====================================================================

create or replace function public.my_ads_v3(p_phone text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  perform public._require_me(p_phone);
  return coalesce((
    select jsonb_agg(a || jsonb_build_object(
             'reward_id', (select w.id from public.rewards w where w.ad_id = (a ->> 'id')::uuid
                            order by w.created_at desc limit 1),
             'coupon_id', (select c.id from public.coupons c
                            where c.ad_id = (a ->> 'id')::uuid and c.status = 'published'
                              and (c.expires_at is null or c.expires_at > now())
                            order by c.created_at desc limit 1)))
      from jsonb_array_elements(public.my_ads_v2(p_phone)) a), '[]'::jsonb);
end;
$$;

create or replace function public.advertiser_profile_v3(p_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select p || jsonb_build_object('ads', coalesce((
           select jsonb_agg(a || jsonb_build_object(
                    'reward_id', (select w.id from public.rewards w where w.ad_id = (a ->> 'id')::uuid
                                   order by w.created_at desc limit 1),
                    'coupon_id', (select c.id from public.coupons c
                                   where c.ad_id = (a ->> 'id')::uuid and c.status = 'published'
                                     and (c.expires_at is null or c.expires_at > now())
                                   order by c.created_at desc limit 1)))
             from jsonb_array_elements(p -> 'ads') a), '[]'::jsonb))
    from (select public.advertiser_profile_v2(p_id) as p) x
   where p is not null;
$$;

revoke execute on function public.my_ads_v3(text), public.advertiser_profile_v3(uuid)
  from public, anon, authenticated;
grant execute on function public.my_ads_v3(text), public.advertiser_profile_v3(uuid)
  to anon, authenticated;

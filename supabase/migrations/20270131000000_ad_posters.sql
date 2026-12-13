-- =====================================================================
-- Video ads get a still picture (poster) shown before the first frame arrives. Idempotent.
--
--   ads.poster_url            '' = none (every ad before this migration, links, pictures).
--   _poster_url_ok()          the poster is a JPEG this member uploaded with a ticket
--                             (R2 or Supabase Storage), or the one the ad already has.
--   advertiser_save_ad_v3()   advertiser_save_ad_v2() + the poster.
--   ads_feed_v4(), my_ads_v3(), advertiser_profile_v3()  also send poster_url.
--
-- Nothing is renamed or removed (HANDOFF §0 rule 6): older apps keep calling v2 and ignore
-- the extra key. The admin saves ads through the table (RLS: admin all), so it only needs
-- the column.
-- =====================================================================

alter table public.ads add column if not exists poster_url text not null default '';

-- A poster the member may attach to the ad: '' (none), the ad's current one (editing without
-- a new file), or a .jpg they uploaded themselves with a ticket.
create or replace function public._poster_url_ok(p_phone text, p_ad_id uuid, p_url text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(p_url, '') = ''
      or (p_ad_id is not null and exists (
            select 1 from public.ads a
             where a.id = p_ad_id and a.owner_phone = p_phone and a.poster_url = p_url))
      or (p_url ~ '\.jpg$' and exists (
            select 1 from public.ad_upload_tickets t
             where t.phone = p_phone
               and t.path ~ '\.jpg$'
               and (p_url like '%/storage/v1/object/public/ads/' || t.path
                    or (public._media_base() <> ''
                        and t.uploaded_at is not null
                        and p_url = public._media_base() || '/' || t.path))));
$$;

create or replace function public.advertiser_save_ad_v3(
  p_phone text, p_id uuid, p_url text, p_media_type text, p_title text, p_description text,
  p_link text, p_expires_at timestamptz, p_category_id uuid, p_new_category text,
  p_governorate text, p_poster_url text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_poster text := trim(coalesce(p_poster_url, ''));
  v_result jsonb;
begin
  perform public._require_advertiser(p_phone);
  -- Checked before saving, against the ad as it was (its current poster may be kept).
  if not public._poster_url_ok(p_phone, p_id, v_poster) then
    raise exception 'صورة الغلاف غير صحيحة، ارفع الفيديو تاني';
  end if;
  v_result := public.advertiser_save_ad_v2(p_phone, p_id, p_url, p_media_type, p_title,
                                           p_description, p_link, p_expires_at, p_category_id,
                                           p_new_category, p_governorate);
  update public.ads
     set poster_url = case when media_type = 'video' then v_poster else '' end
   where id = (v_result ->> 'id')::uuid;
  return v_result;
end;
$$;

-- Same feed as before, plus the poster.
create or replace function public.ads_feed_v4()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'ads', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', a.id, 'url', a.url, 'link', a.link, 'media_type', a.media_type,
               'poster_url', a.poster_url,
               'title', a.title, 'description', a.description, 'expires_at', a.expires_at,
               'created_at', a.created_at, 'category_id', a.category_id,
               'governorate', a.governorate,
               'reward_id', (select w.id from public.rewards w where w.ad_id = a.id
                              order by w.created_at desc limit 1),
               'coupon_id', (select c.id from public.coupons c
                              where c.ad_id = a.id and c.status = 'published'
                                and (c.expires_at is null or c.expires_at > now())
                              order by c.created_at desc limit 1),
               'advertiser', case when m.phone is null then null else jsonb_build_object(
                 'id', m.id, 'name', m.name, 'governorate', m.governorate,
                 'has_avatar', m.avatar <> '') end)
             order by a.sort_order, a.created_at desc)
        from public.ads a
        left join public.members m on m.phone = a.owner_phone
       where a.status = 'published' and (a.expires_at is null or a.expires_at > now())), '[]'::jsonb),
    'categories', coalesce((
      select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'color', c.color)
                       order by c.sort_order, c.created_at)
        from public.ad_categories c where c.status = 'active'), '[]'::jsonb));
$$;

-- The owner's ads and the public advertiser page (cards with a video): same as before + poster.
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
             'poster_url', coalesce((select x.poster_url from public.ads x
                                      where x.id = (a ->> 'id')::uuid), ''),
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
                    'poster_url', coalesce((select x.poster_url from public.ads x
                                             where x.id = (a ->> 'id')::uuid), ''),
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

revoke execute on function
  public._poster_url_ok(text, uuid, text),
  public.advertiser_save_ad_v3(text, uuid, text, text, text, text, text, timestamptz, uuid, text, text, text)
from public, anon, authenticated;

grant execute on function
  public.advertiser_save_ad_v3(text, uuid, text, text, text, text, text, timestamptz, uuid, text, text, text)
to anon, authenticated;

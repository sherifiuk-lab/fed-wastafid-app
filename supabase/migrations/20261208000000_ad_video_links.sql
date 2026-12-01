-- =====================================================================
-- Video links in ads (owner's request, 2026-12). Idempotent.
--
-- Advertisers may now publish a Facebook, TikTok or Instagram video link, not only YouTube.
-- The app shows these in the sites' own players. Only advertiser_save_ad changes (same
-- arguments, same privileges).
-- =====================================================================

create or replace function public.advertiser_save_ad(
  p_phone text, p_id uuid, p_url text, p_media_type text, p_title text, p_description text,
  p_link text, p_expires_at timestamptz)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_status text := case when public._needs_approval() then 'pending' else 'published' end;
  v_url    text := trim(coalesce(p_url, ''));
  v_link   text := left(trim(coalesce(p_link, '')), 500);
  v_media  text := coalesce(p_media_type, '');
  v_base   text := public._media_base();
  v_id     uuid;
  v_name   text;
begin
  perform public._require_advertiser(p_phone);
  if coalesce(trim(p_title), '') = '' then
    raise exception 'اكتب عنوان للإعلان';
  end if;
  if p_expires_at is null or p_expires_at <= now() then
    raise exception 'اختار تاريخ انتهاء الإعلان';
  end if;
  if p_expires_at > now() + interval '365 days' then
    raise exception 'أقصى مدة للإعلان سنة';
  end if;
  if v_media not in ('', 'image', 'video') then
    raise exception 'نوع الإعلان غير معروف';
  end if;
  -- A file this advertiser uploaded with a ticket (Supabase Storage or R2), or a video link
  -- (YouTube, Facebook, TikTok, Instagram: the app plays them in their own players).
  if not (
       exists (select 1 from public.ad_upload_tickets t
                where t.phone = p_phone and v_url like '%/storage/v1/object/public/ads/' || t.path)
       or (v_base <> '' and exists (select 1 from public.ad_upload_tickets t
                                     where t.phone = p_phone and t.uploaded_at is not null
                                       and v_url = v_base || '/' || t.path))
       or v_url ~* '^https://([a-z0-9-]+\.)*(youtube\.com|youtu\.be|facebook\.com|fb\.watch|tiktok\.com|instagram\.com)/'
       or (p_id is not null and exists (select 1 from public.ads a
                                         where a.id = p_id and a.owner_phone = p_phone and a.url = v_url))) then
    raise exception 'ارفع صورة أو فيديو، أو حط رابط يوتيوب';
  end if;
  if v_link <> '' and v_link !~* '^https?://' then
    raise exception 'الرابط لازم يبدأ بـ https://';
  end if;

  if p_id is null then
    insert into public.ads (url, link, media_type, title, description, expires_at, status, owner_phone, sort_order)
    values (v_url, v_link, v_media, left(trim(p_title), 120), left(trim(coalesce(p_description, '')), 2000),
            p_expires_at, v_status, p_phone,
            coalesce((select max(a.sort_order) + 1 from public.ads a), 0))
    returning id into v_id;
  else
    update public.ads
       set url = v_url, link = v_link, media_type = v_media, title = left(trim(p_title), 120),
           description = left(trim(coalesce(p_description, '')), 2000), expires_at = p_expires_at,
           status = v_status, review_note = ''
     where id = p_id and owner_phone = p_phone
    returning id into v_id;
    if v_id is null then
      raise exception 'الإعلان ده مش بتاعك';
    end if;
  end if;

  select m.name into v_name from public.members m where m.phone = p_phone;
  insert into public.admin_notifications (title, body)
  values (case when v_status = 'pending' then 'إعلان مستني موافقتك' else 'إعلان جديد من معلن' end,
          v_name || ' (' || p_phone || '): ' || left(trim(p_title), 120));
  return jsonb_build_object('id', v_id, 'status', v_status);
end;
$$;

revoke execute on function
  public.advertiser_save_ad(text, uuid, text, text, text, text, text, timestamptz)
from public;
grant execute on function
  public.advertiser_save_ad(text, uuid, text, text, text, text, text, timestamptz)
to anon, authenticated;

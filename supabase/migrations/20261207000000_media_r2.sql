-- =====================================================================
-- Ad files on Cloudflare R2 (owner's request, 2026-12). Idempotent.
--
-- Photos and videos are served from R2 (media.rontab.com): free downloads however many
-- members watch. The database still decides who may upload, exactly as before:
--
--   1. request_ad_upload() (advertisers) or admin_request_upload() (admins) hands out a
--      one-time path, as before.
--   2. The upload endpoint (Cloudflare Pages Function, functions/api/media/upload.ts) calls
--      claim_media_upload() with the publishable key. Only a fresh, unused ticket passes;
--      then the endpoint stores the file in R2 under that exact path.
--   3. advertiser_save_ad() accepts the R2 address of a claimed ticket.
--
-- No secret key anywhere: the ticket path (a random uuid) is the permission, as it already
-- is for the Supabase Storage policy. Files already in Supabase Storage keep working.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 0. Settings, ticket columns, helper
-- ---------------------------------------------------------------------

insert into public.settings (key, value) values
  ('media_base_url', '"https://media.rontab.com"'::jsonb)
on conflict (key) do nothing;

alter table public.ad_upload_tickets add column if not exists uploaded_at timestamptz;
alter table public.ad_upload_tickets add column if not exists bytes       bigint;
alter table public.ad_upload_tickets add column if not exists mime        text;

-- Public base address of the R2 bucket, without a trailing slash ('' = not set up).
create or replace function public._media_base()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(rtrim((select s.value #>> '{}' from public.settings s where s.key = 'media_base_url'), '/'), '');
$$;

-- ---------------------------------------------------------------------
-- 1. Admin upload tickets
-- ---------------------------------------------------------------------

create or replace function public.admin_request_upload(p_ext text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ext  text := lower(coalesce(p_ext, ''));
  v_path text;
begin
  if not public.is_admin() then
    raise exception 'not allowed';
  end if;
  if v_ext not in ('jpg', 'jpeg', 'png', 'webp', 'gif', 'mp4', 'm4v', 'webm', 'mov', 'mkv', 'ogv', '3gp') then
    raise exception 'نوع الملف غير مدعوم';
  end if;
  v_path := 'admin/' || gen_random_uuid() || '.' || v_ext;
  insert into public.ad_upload_tickets (path, phone) values (v_path, '');
  delete from public.ad_upload_tickets where created_at < now() - interval '2 days';
  return v_path;
end;
$$;

-- ---------------------------------------------------------------------
-- 2. The upload endpoint's check: one file per fresh ticket, 50 MB at most
-- ---------------------------------------------------------------------

create or replace function public.claim_media_upload(p_path text, p_bytes bigint, p_mime text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_path text;
begin
  if coalesce(p_path, '') !~ '^(members|admin)/[0-9a-f-]{36}\.[a-z0-9]{2,4}$' then
    raise exception 'مسار الملف غير صحيح';
  end if;
  if coalesce(p_bytes, 0) < 1 or p_bytes > 52428800 then
    raise exception 'الملف أكبر من 50 ميجا';
  end if;
  if coalesce(p_mime, '') !~ '^(image|video)/[a-z0-9.+-]+$' then
    raise exception 'نوع الملف غير مدعوم';
  end if;

  update public.ad_upload_tickets t
     set uploaded_at = now(), bytes = p_bytes, mime = p_mime
   where t.path = p_path
     and t.uploaded_at is null
     and t.created_at > now() - interval '1 hour'
  returning t.path into v_path;

  if v_path is null then
    raise exception 'إذن الرفع انتهى، جرّب تاني';
  end if;
  return true;
end;
$$;

-- ---------------------------------------------------------------------
-- 3. advertiser_save_ad: also accept the R2 address of a claimed ticket
-- ---------------------------------------------------------------------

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
  -- A file this advertiser uploaded with a ticket (Supabase Storage or R2), or a YouTube link.
  if not (
       exists (select 1 from public.ad_upload_tickets t
                where t.phone = p_phone and v_url like '%/storage/v1/object/public/ads/' || t.path)
       or (v_base <> '' and exists (select 1 from public.ad_upload_tickets t
                                     where t.phone = p_phone and t.uploaded_at is not null
                                       and v_url = v_base || '/' || t.path))
       or v_url ~* '^https://(www\.|m\.)?(youtube\.com|youtu\.be)/'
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

-- ---------------------------------------------------------------------
-- 4. Privileges
-- ---------------------------------------------------------------------

revoke execute on function
  public._media_base(),
  public.admin_request_upload(text),
  public.claim_media_upload(text, bigint, text),
  public.advertiser_save_ad(text, uuid, text, text, text, text, text, timestamptz)
from public, anon, authenticated;

-- The upload endpoint calls with the publishable key (anon).
grant execute on function public.claim_media_upload(text, bigint, text) to anon, authenticated;
grant execute on function
  public.advertiser_save_ad(text, uuid, text, text, text, text, text, timestamptz)
to anon, authenticated;
grant execute on function public.admin_request_upload(text) to authenticated;

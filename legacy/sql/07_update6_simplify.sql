-- =====================================================================
--  فيد واستفيد - تحديث 6: تبسيط التطبيق + النقاط على الفتح الحقيقي للروابط
--  شغّل قبله التحديث 5 (الحماية). الصق الملف كله في SQL Editor ثم Run.
--  آمن لإعادة التشغيل.
--  ⚠️ يحذف نهائياً: الجروبات، الحالات والريلز، الإعجابات والتعليقات، إعلانات الأعضاء.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1) تنظيف: حذف الدوال والجداول التي لم تعد مستخدمة
-- ---------------------------------------------------------------------
do $$
declare
  f text;
  d record;
begin
  foreach f in array array[
    'ad_feed', 'ad_action', 'ad_action__impl', '_ad_award', 'ad_comments_list', 'ad_comment_add', 'ad_comment_add__impl',
    'app_presence', 'app_presence__impl', 'groups_list', 'group_join', 'group_join__impl', 'group_leave', 'group_leave__impl',
    'group_posts_list', 'group_posts_list__impl', 'group_posts_admin', '_group_posts_rows', 'group_react', 'group_react__impl',
    'group_members_admin', 'group_post_add', 'group_post_add__impl', 'group_post_delete_own', 'group_post_delete_own__impl',
    'status_add', 'status_add__impl', 'status_feed', 'status_image', 'status_seen', 'status_seen__impl',
    'status_viewers', 'status_viewers__impl', 'status_delete', 'status_delete__impl', 'status_upload_ticket', 'status_upload_ticket__impl',
    'set_my_avatar', 'set_my_avatar__impl', 'my_flags', 'my_flags__impl', 'ad_upload_ticket', 'ad_upload_ticket__impl',
    'ad_ticket_valid', 'user_ad_submit', 'user_ad_submit__impl', 'my_ads', 'my_ads__impl', 'my_ad_stop', 'my_ad_stop__impl'
  ] loop
    for d in select p.oid from pg_proc p join pg_namespace n on n.oid = p.pronamespace
             where n.nspname = 'public' and p.proname = f loop
      execute format('drop function if exists public.%I(%s) cascade', f, pg_get_function_identity_arguments(d.oid));
    end loop;
  end loop;
end $$;

drop policy if exists "ads files: advertiser insert" on storage.objects;

drop table if exists public.ad_views, public.ad_reactions, public.ad_shares, public.ad_comments, public.ad_points,
  public.group_post_reactions, public.group_post_views, public.group_bans, public.group_posts, public.group_members,
  public.groups, public.status_views, public.statuses, public.ad_owners, public.ad_upload_tickets cascade;

-- الإعلانات المعلقة/المرفوضة من الأعضاء لم تعد موجودة
delete from public.ads where status <> 'published';
alter table public.ads drop column if exists weeks;
alter table public.ads drop column if exists owner_name;
alter table public.ads drop column if exists owner_key;

create or replace function public._account_payload(p_phone text, p_token text)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object('token', p_token, 'name', m.name, 'phone', m.phone, 'points', m.points,
                            'invited_by', m.invited_by, 'avatar', m.avatar)
  from public.members m where m.phone = p_phone;
$$;
revoke all on function public._account_payload(text, text) from public, anon, authenticated;

alter table public.members drop column if exists can_advertise;
alter table public.members drop column if exists last_seen;

-- ---------------------------------------------------------------------
-- 2) إعدادات النقاط (تتغير من لوحة الإدارة)
-- ---------------------------------------------------------------------
insert into public.settings (key, value) values
  ('points_per_open', '1'::jsonb), ('points_per_signup', '5'::jsonb), ('daily_points_cap', '20'::jsonb)
on conflict (key) do nothing;

create or replace function public._setting_int(p_key text, p_default integer)
returns integer
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((select (value #>> '{}')::integer from public.settings
                   where key = p_key and (value #>> '{}') ~ '^[0-9]{1,6}$'), p_default);
$$;

-- بصمة IP الزائر (مشفرة) لمنع تكرار الفتح من نفس الشبكة
create or replace function public._ip_hash()
returns text
language sql
stable
security definer
set search_path = public, extensions
as $$
  select encode(extensions.digest(coalesce(
    nullif((nullif(current_setting('request.headers', true), '')::json ->> 'cf-connecting-ip'), ''),
    nullif(split_part((nullif(current_setting('request.headers', true), '')::json ->> 'x-forwarded-for'), ',', 1), ''),
    nullif((nullif(current_setting('request.headers', true), '')::json ->> 'x-real-ip'), ''),
    'unknown') || ':fw', 'sha256'), 'hex');
$$;


-- ---------------------------------------------------------------------
-- 3) جهات الاتصال (شجرة العضو) في جدول خاص — لم تعد تُسجل كأعضاء
-- ---------------------------------------------------------------------
create table if not exists public.contacts (
  owner_phone text not null,
  phone       text not null,
  name        text not null default '',
  created_at  timestamptz not null default now(),
  primary key (owner_phone, phone)
);
alter table public.contacts enable row level security;
drop policy if exists "contacts: admin all" on public.contacts;
create policy "contacts: admin all" on public.contacts
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- حفظ جهات الاتصال (بدون نقاط: النقاط على الفتح الحقيقي للرابط)
create or replace function public.add_members__impl(p_sender_phone text, p_contacts jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  c         jsonb;
  v_phone   text;
  v_ins     integer;
  v_added   integer := 0;
  v_points  integer;
begin
  if not exists (select 1 from public.members where phone = p_sender_phone) then
    raise exception 'المرسل غير مسجل';
  end if;
  if jsonb_typeof(p_contacts) <> 'array' or jsonb_array_length(p_contacts) > 500 then
    raise exception 'قائمة الأسماء غير صالحة أو أكبر من 500';
  end if;
  for c in select * from jsonb_array_elements(p_contacts) loop
    v_phone := c ->> 'phone';
    if v_phone ~ '^01[0125][0-9]{8}$' and v_phone <> p_sender_phone then
      insert into public.contacts (owner_phone, phone, name)
      values (p_sender_phone, v_phone, left(coalesce(nullif(trim(c ->> 'name'), ''), 'صديق'), 80))
      on conflict do nothing;
      get diagnostics v_ins = row_count;
      v_added := v_added + v_ins;
    end if;
  end loop;
  select points into v_points from public.members where phone = p_sender_phone;
  return jsonb_build_object('added', v_added, 'points', v_points);
end;
$$;
revoke all on function public.add_members__impl(text, jsonb) from public, anon, authenticated;

-- الأرقام المفعّلة فعلاً في التطبيق
create or replace function public.check_phones(p_phones text[])
returns text[]
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(array_agg(phone), '{}') from public.members
  where phone = any(p_phones) and pin_hash is not null;
$$;

-- ---------------------------------------------------------------------
-- 4) تتبع فتح الروابط + مكافأة التسجيل من الرابط
-- ---------------------------------------------------------------------
create table if not exists public.ad_opens (
  id           bigserial primary key,
  ad_key       text not null default '',
  sharer_phone text not null,
  device_id    text not null,
  ip_hash      text not null,
  awarded      integer not null default 0,
  created_at   timestamptz not null default now(),
  unique (sharer_phone, ad_key, device_id)
);
create index if not exists ad_opens_sharer_idx on public.ad_opens (sharer_phone, created_at desc);
create index if not exists ad_opens_ad_idx on public.ad_opens (ad_key);
alter table public.ad_opens enable row level security;
drop policy if exists "ad_opens: admin all" on public.ad_opens;
create policy "ad_opens: admin all" on public.ad_opens
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

create table if not exists public.referral_signups (
  new_phone     text primary key,
  inviter_phone text not null,
  ip_hash       text not null,
  awarded       integer not null default 0,
  created_at    timestamptz not null default now()
);
create index if not exists referral_signups_inviter_idx on public.referral_signups (inviter_phone, created_at desc);
alter table public.referral_signups enable row level security;
drop policy if exists "referral_signups: admin all" on public.referral_signups;
create policy "referral_signups: admin all" on public.referral_signups
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- نقاط اليوم من الروابط (للحد الأقصى اليومي)
create or replace function public._points_today(p_phone text)
returns integer
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((select sum(awarded) from public.ad_opens where sharer_phone = p_phone and created_at > date_trunc('day', now())), 0)
       + coalesce((select sum(awarded) from public.referral_signups where inviter_phone = p_phone and created_at > date_trunc('day', now())), 0);
$$;

-- يُستدعى عند فتح رابط عضو. النقطة تُحسب مرة لكل جهاز ولكل شبكة في اليوم، وبحد أقصى يومي.
create or replace function public.track_open(p_ref_phone text, p_ad_id uuid, p_device text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_key     text := coalesce(p_ad_id::text, '');
  v_ip      text := public._ip_hash();
  v_id      bigint;
  v_points  integer := public._setting_int('points_per_open', 1);
  v_cap     integer := public._setting_int('daily_points_cap', 20);
begin
  if p_ref_phone is null or coalesce(p_device, '') !~ '^[A-Za-z0-9-]{8,64}$' then
    return jsonb_build_object('counted', false);
  end if;
  if not exists (select 1 from public.members where phone = p_ref_phone and pin_hash is not null) then
    return jsonb_build_object('counted', false);
  end if;
  -- صاحب الرابط نفسه لا يكسب من فتحه
  if public._session_phone() is not distinct from p_ref_phone then
    return jsonb_build_object('counted', false, 'self', true);
  end if;
  if p_ad_id is not null and not exists (select 1 from public.ads where id = p_ad_id) then
    v_key := '';
  end if;

  insert into public.ad_opens (ad_key, sharer_phone, device_id, ip_hash)
  values (v_key, p_ref_phone, p_device, v_ip)
  on conflict do nothing
  returning id into v_id;
  if v_id is null then
    return jsonb_build_object('counted', false);
  end if;

  if v_points > 0
     and not exists (select 1 from public.ad_opens where sharer_phone = p_ref_phone and ip_hash = v_ip
                     and awarded > 0 and created_at > now() - interval '24 hours')
     and public._points_today(p_ref_phone) + v_points <= v_cap then
    update public.ad_opens set awarded = v_points where id = v_id;
    update public.members set points = points + v_points where phone = p_ref_phone;
    return jsonb_build_object('counted', true, 'awarded', v_points);
  end if;
  return jsonb_build_object('counted', true, 'awarded', 0);
end;
$$;

-- حساب جديد (+ مكافأة لصاحب الرابط). الرقم المحفوظ كجهة اتصال فقط أو بدون كود يمكن تفعيله.
drop function if exists public.register_account(text, text, text, text);
drop function if exists public.register_account(text, text, text, text, text);
create function public.register_account(p_name text, p_phone text, p_invited_by text, p_pin text, p_ref_phone text default null)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_existing public.members;
  v_bonus    integer := public._setting_int('points_per_signup', 5);
  v_cap      integer := public._setting_int('daily_points_cap', 20);
  v_ip       text := public._ip_hash();
  v_award    integer := 0;
begin
  if coalesce(p_pin, '') !~ '^[0-9]{4,6}$' then
    raise exception 'الكود السري لازم يكون من 4 إلى 6 أرقام';
  end if;
  if p_phone !~ '^01[0125][0-9]{8}$' then
    raise exception 'رقم الهاتف غير صالح';
  end if;
  select * into v_existing from public.members where phone = p_phone;
  if found and v_existing.pin_hash is not null then
    raise exception 'هذا الرقم مسجل بالفعل، ادخل بالكود السري الخاص به';
  end if;

  if found then
    -- رقم موجود بدون كود (أُضيف قديماً كجهة اتصال): نفعّله لصاحبه
    update public.members
       set name = left(trim(p_name), 80), pin_hash = extensions.crypt(p_pin, extensions.gen_salt('bf', 8))
     where phone = p_phone;
  else
    insert into public.members (name, phone, invited_by)
    values (left(trim(p_name), 80), p_phone, nullif(left(trim(coalesce(p_invited_by, '')), 120), ''));
    update public.members set pin_hash = extensions.crypt(p_pin, extensions.gen_salt('bf', 8)) where phone = p_phone;
    insert into public.admin_notifications (title, body)
    values ('عضو جديد', left(trim(p_name), 80) || ' (' || p_phone || ') انضم للتطبيق');
  end if;

  -- مكافأة صاحب الرابط: مرة لكل رقم جديد، ومرة لكل شبكة في اليوم، وبحد أقصى يومي
  if p_ref_phone is not null and p_ref_phone <> p_phone
     and exists (select 1 from public.members where phone = p_ref_phone and pin_hash is not null)
     and not exists (select 1 from public.referral_signups where new_phone = p_phone) then
    if v_bonus > 0
       and not exists (select 1 from public.referral_signups where inviter_phone = p_ref_phone and ip_hash = v_ip
                       and awarded > 0 and created_at > now() - interval '24 hours')
       and public._points_today(p_ref_phone) + v_bonus <= v_cap then
      v_award := v_bonus;
      update public.members set points = points + v_bonus where phone = p_ref_phone;
    end if;
    insert into public.referral_signups (new_phone, inviter_phone, ip_hash, awarded)
    values (p_phone, p_ref_phone, v_ip, v_award);
  end if;

  return public._account_payload(p_phone, public._new_session(p_phone));
end;
$$;

-- الدخول لرقم بدون كود: نوجهه لإنشاء الحساب
create or replace function public.login_account(p_phone text, p_pin text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_m public.members;
begin
  select * into v_m from public.members where phone = p_phone;
  if not found or v_m.pin_hash is null then
    raise exception 'هذا الرقم غير مسجل، أنشئ حساباً جديداً';
  end if;
  if v_m.locked_until is not null and v_m.locked_until > now() then
    return jsonb_build_object('error', 'محاولات كثيرة خاطئة، حاول بعد ' ||
      ceil(extract(epoch from (v_m.locked_until - now())) / 60) || ' دقيقة');
  end if;
  if extensions.crypt(coalesce(p_pin, ''), v_m.pin_hash) <> v_m.pin_hash then
    update public.members
      set failed_logins = case when failed_logins + 1 >= 5 then 0 else failed_logins + 1 end,
          locked_until = case when failed_logins + 1 >= 5 then now() + interval '15 minutes' else null end
      where phone = p_phone;
    return jsonb_build_object('error', case when v_m.failed_logins + 1 >= 5
      then 'محاولات كثيرة خاطئة، تم قفل الدخول 15 دقيقة'
      else 'الكود السري غير صحيح (متبقي ' || (4 - v_m.failed_logins) || ' محاولات)' end);
  end if;
  update public.members set failed_logins = 0, locked_until = null where phone = p_phone;
  return public._account_payload(p_phone, public._new_session(p_phone));
end;
$$;

-- إحصائياتي: كم مرة اتفتح رابطي وكم نقطة كسبت
create or replace function public.my_share_stats(p_phone text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  perform public._require_me(p_phone);
  return jsonb_build_object(
    'opens_total', (select count(*) from public.ad_opens where sharer_phone = p_phone),
    'opens_today', (select count(*) from public.ad_opens where sharer_phone = p_phone and created_at > date_trunc('day', now())),
    'open_points', (select coalesce(sum(awarded), 0) from public.ad_opens where sharer_phone = p_phone),
    'signups',     (select count(*) from public.referral_signups where inviter_phone = p_phone),
    'signup_points', (select coalesce(sum(awarded), 0) from public.referral_signups where inviter_phone = p_phone),
    'points_today', public._points_today(p_phone),
    'daily_cap',   public._setting_int('daily_points_cap', 20),
    'contacts',    (select count(*) from public.contacts where owner_phone = p_phone),
    'per_ad',      coalesce((select jsonb_object_agg(ad_key, c) from (
                     select ad_key, count(*) as c from public.ad_opens where sharer_phone = p_phone group by ad_key) x), '{}'::jsonb)
  );
end;
$$;

-- إحصائيات الإدارة
create or replace function public.admin_share_stats()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'لا تملك صلاحية تنفيذ هذه العملية';
  end if;
  return jsonb_build_object(
    'opens_total',   (select count(*) from public.ad_opens),
    'opens_today',   (select count(*) from public.ad_opens where created_at > date_trunc('day', now())),
    'signups_total', (select count(*) from public.referral_signups),
    'contacts_total',(select count(distinct phone) from public.contacts),
    'points_given',  (select coalesce(sum(awarded), 0) from public.ad_opens) + (select coalesce(sum(awarded), 0) from public.referral_signups),
    'per_ad', coalesce((select jsonb_object_agg(ad_key, jsonb_build_object('opens', c, 'sharers', s)) from (
                select ad_key, count(*) as c, count(distinct sharer_phone) as s from public.ad_opens group by ad_key) x), '{}'::jsonb),
    'top_sharers', coalesce((select jsonb_agg(t) from (
                select m.name, o.sharer_phone as phone, count(*) as opens, coalesce(sum(o.awarded), 0) as points
                from public.ad_opens o left join public.members m on m.phone = o.sharer_phone
                group by m.name, o.sharer_phone order by count(*) desc limit 10) t), '[]'::jsonb)
  );
end;
$$;

-- ---------------------------------------------------------------------
-- 5) الصلاحيات
-- ---------------------------------------------------------------------
revoke all on function public._setting_int(text, integer)          from public, anon, authenticated;
revoke all on function public._ip_hash()                           from public, anon, authenticated;
revoke all on function public._points_today(text)                  from public, anon, authenticated;
revoke all on function public.track_open(text, uuid, text)         from public;
revoke all on function public.register_account(text, text, text, text, text) from public;
revoke all on function public.login_account(text, text)            from public;
revoke all on function public.my_share_stats(text)                 from public;
revoke all on function public.admin_share_stats()                  from public;
revoke all on function public.check_phones(text[])                 from public;
grant execute on function public.track_open(text, uuid, text)       to anon, authenticated;
grant execute on function public.register_account(text, text, text, text, text) to anon, authenticated;
grant execute on function public.login_account(text, text)          to anon, authenticated;
grant execute on function public.my_share_stats(text)               to anon, authenticated;
grant execute on function public.admin_share_stats()                to authenticated;
grant execute on function public.check_phones(text[])               to anon, authenticated;

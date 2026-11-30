-- =====================================================================
--  فيد واستفيد - تحديث 5: حماية الحسابات بكود سري + ريلز في الحالات
--  شغّل قبله التحديثات 1 و 2 و 3 و 4.
--  الصق الملف كله في: Supabase > SQL Editor > New query > Run
--  آمن لإعادة التشغيل، ولا يمسح أي بيانات.
--  ⚠️ بعد هذا التحديث لا تعِد تشغيل ملفات التحديثات القديمة (1-4)،
--     وإن فعلت شغّل هذا الملف بعدها مباشرة.
-- =====================================================================

create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------------
-- 1) الكود السري والجلسات
-- ---------------------------------------------------------------------
alter table public.members add column if not exists pin_hash      text;
alter table public.members add column if not exists failed_logins integer not null default 0;
alter table public.members add column if not exists locked_until  timestamptz;

create table if not exists public.member_sessions (
  token_hash  text primary key,
  phone       text not null,
  created_at  timestamptz not null default now(),
  last_used   timestamptz not null default now()
);
create index if not exists member_sessions_phone_idx on public.member_sessions (phone);
alter table public.member_sessions enable row level security;
drop policy if exists "member_sessions: admin all" on public.member_sessions;
create policy "member_sessions: admin all" on public.member_sessions
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- رقم صاحب الجلسة من الهيدر x-fw-token
create or replace function public._session_phone()
returns text
language sql
stable
security definer
set search_path = public, extensions
as $$
  select s.phone from public.member_sessions s
  where s.token_hash = encode(extensions.digest(
          coalesce(nullif(current_setting('request.headers', true), '')::json ->> 'x-fw-token', ''), 'sha256'), 'hex')
  limit 1;
$$;

create or replace function public._require_me(p_phone text)
returns void
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if p_phone is null then return; end if;
  if public._session_phone() is distinct from p_phone then
    raise exception 'انتهت الجلسة، سجّل الدخول مرة أخرى' using errcode = '28000';
  end if;
end;
$$;

create or replace function public._new_session(p_phone text)
returns text
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_token text := encode(extensions.gen_random_bytes(32), 'hex');
begin
  insert into public.member_sessions (token_hash, phone)
  values (encode(extensions.digest(v_token, 'sha256'), 'hex'), p_phone);
  -- نحتفظ بآخر 5 أجهزة فقط
  delete from public.member_sessions where phone = p_phone and token_hash not in (
    select token_hash from public.member_sessions where phone = p_phone order by created_at desc limit 5);
  return v_token;
end;
$$;

create or replace function public._account_payload(p_phone text, p_token text)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object('token', p_token, 'name', m.name, 'phone', m.phone, 'points', m.points,
                            'invited_by', m.invited_by, 'avatar', m.avatar, 'can_advertise', m.can_advertise)
  from public.members m where m.phone = p_phone;
$$;

-- هل الرقم مسجل؟ وهل له كود سري؟
create or replace function public.account_status(p_phone text)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'exists',  exists (select 1 from public.members where phone = p_phone),
    'has_pin', exists (select 1 from public.members where phone = p_phone and pin_hash is not null));
$$;

-- حساب جديد (الرقم المسجل لشخص آخر مرفوض)
create or replace function public.register_account(p_name text, p_phone text, p_invited_by text, p_pin text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
  if coalesce(p_pin, '') !~ '^[0-9]{4,6}$' then
    raise exception 'الكود السري لازم يكون من 4 إلى 6 أرقام';
  end if;
  if exists (select 1 from public.members where phone = p_phone) then
    raise exception 'هذا الرقم مسجل بالفعل، ادخل بالكود السري الخاص به';
  end if;
  perform public.register_user(p_name, p_phone, p_invited_by);
  update public.members set pin_hash = extensions.crypt(p_pin, extensions.gen_salt('bf', 8)) where phone = p_phone;
  return public._account_payload(p_phone, public._new_session(p_phone));
end;
$$;

-- تسجيل الدخول (5 محاولات خاطئة = قفل 15 دقيقة)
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
  if not found then
    raise exception 'هذا الرقم غير مسجل، أنشئ حساباً جديداً';
  end if;
  if v_m.pin_hash is null then
    raise exception 'لم يتم تعيين كود سري لهذا الحساب بعد، تواصل مع الإدارة';
  end if;
  -- ملاحظة: نرجع الخطأ كقيمة (وليس exception) حتى يُحفظ عدّاد المحاولات الخاطئة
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

-- الحسابات القديمة (قبل هذا التحديث) تعيّن كودها مرة واحدة من جهازها
create or replace function public.claim_pin(p_phone text, p_pin text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
  if coalesce(p_pin, '') !~ '^[0-9]{4,6}$' then
    raise exception 'الكود السري لازم يكون من 4 إلى 6 أرقام';
  end if;
  update public.members set pin_hash = extensions.crypt(p_pin, extensions.gen_salt('bf', 8))
  where phone = p_phone and pin_hash is null;
  if not found then
    raise exception 'هذا الحساب محمي بكود سري بالفعل، ادخل به';
  end if;
  return public._account_payload(p_phone, public._new_session(p_phone));
end;
$$;

create or replace function public.change_pin(p_phone text, p_old text, p_new text)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
  perform public._require_me(p_phone);
  if coalesce(p_new, '') !~ '^[0-9]{4,6}$' then
    raise exception 'الكود السري لازم يكون من 4 إلى 6 أرقام';
  end if;
  update public.members set pin_hash = extensions.crypt(p_new, extensions.gen_salt('bf', 8))
  where phone = p_phone and extensions.crypt(coalesce(p_old, ''), pin_hash) = pin_hash;
  if not found then raise exception 'الكود الحالي غير صحيح'; end if;
end;
$$;

create or replace function public.logout_session()
returns void
language sql
security definer
set search_path = public, extensions
as $$
  delete from public.member_sessions
  where token_hash = encode(extensions.digest(
          coalesce(nullif(current_setting('request.headers', true), '')::json ->> 'x-fw-token', ''), 'sha256'), 'hex');
$$;

-- الإدارة: إعادة تعيين كود عضو نسيه (يعيّن كوداً جديداً من جهازه بعدها)
create or replace function public.admin_reset_pin(p_phone text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'لا تملك صلاحية تنفيذ هذه العملية';
  end if;
  update public.members set pin_hash = null, failed_logins = 0, locked_until = null where phone = p_phone;
  delete from public.member_sessions where phone = p_phone;
end;
$$;

-- التسجيل القديم بدون كود لم يعد متاحاً للتطبيق
revoke all on function public.register_user(text, text, text) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 2) ريلز (فيديو قصير) في الحالات
-- ---------------------------------------------------------------------
alter table public.statuses add column if not exists media_url text not null default '';
alter table public.statuses drop constraint if exists statuses_kind_check;
alter table public.statuses add constraint statuses_kind_check check (kind in ('text', 'image', 'video'));

create or replace function public.status_upload_ticket(p_phone text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_token text := replace(gen_random_uuid()::text, '-', '');
begin
  if not exists (select 1 from public.members where phone = p_phone) then
    raise exception 'سجّل بياناتك أولاً';
  end if;
  if (select count(*) from public.ad_upload_tickets where phone = p_phone and created_at > now() - interval '24 hours') >= 20 then
    raise exception 'وصلت للحد الأقصى للرفع اليوم';
  end if;
  insert into public.ad_upload_tickets (token, phone) values (v_token, p_phone);
  return v_token;
end;
$$;

-- رفع ملفات المعلنين (u/) والريلز (s/) بتذكرة صالحة
drop policy if exists "ads files: advertiser insert" on storage.objects;
create policy "ads files: advertiser insert" on storage.objects
  for insert to anon, authenticated
  with check (
    bucket_id = 'ads'
    and (storage.foldername(name))[1] in ('u', 's')
    and public.ad_ticket_valid((storage.foldername(name))[2])
  );

drop function if exists public.status_add(text, text, text, text, text, text);
drop function if exists public.status_add(text, text, text, text, text, text, text);
drop function if exists public.status_add__impl(text, text, text, text, text, text);
drop function if exists public.status_add__impl(text, text, text, text, text, text, text);
create function public.status_add(p_phone text, p_kind text, p_body text, p_bg text, p_image_data text,
                                  p_thumb text default '', p_media_url text default '')
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_member public.members;
  v_id     uuid;
begin
  select * into v_member from public.members where phone = p_phone;
  if not found then raise exception 'سجّل بياناتك أولاً'; end if;
  if p_kind not in ('text', 'image', 'video') then raise exception 'نوع حالة غير معروف'; end if;
  if p_kind = 'text' and coalesce(trim(p_body), '') = '' then raise exception 'اكتب نص الحالة'; end if;
  if p_kind = 'image' and coalesce(p_image_data, '') !~ '^data:image/(jpeg|png|webp);base64,' then
    raise exception 'صورة غير صالحة';
  end if;
  if p_kind = 'video' and coalesce(p_media_url, '') !~ '^https?://[^ ]+/storage/v1/object/public/ads/s/' then
    raise exception 'فيديو غير صالح';
  end if;
  if coalesce(p_thumb, '') <> '' and p_thumb !~ '^data:image/(jpeg|png|webp);base64,' then
    raise exception 'صورة غير صالحة';
  end if;
  if (select count(*) from public.statuses where phone = p_phone and created_at > now() - interval '24 hours') >= 15 then
    raise exception 'وصلت للحد الأقصى (15 حالة في اليوم)';
  end if;
  delete from public.statuses where created_at < now() - interval '2 days';
  insert into public.statuses (phone, name, kind, body, bg, image_data, thumb, media_url)
  values (p_phone, v_member.name, p_kind, left(trim(coalesce(p_body, '')), 700),
          coalesce(nullif(p_bg, ''), '#00a884'),
          case when p_kind = 'image' then p_image_data else '' end,
          case when p_kind in ('image', 'video') then coalesce(p_thumb, '') else '' end,
          case when p_kind = 'video' then p_media_url else '' end)
  returning id into v_id;
  return v_id;
end;
$$;

drop function if exists public.status_feed(text);
create function public.status_feed(p_phone text default null)
returns table (
  id         uuid,
  owner      text,
  name       text,
  kind       text,
  body       text,
  bg         text,
  thumb      text,
  media_url  text,
  avatar     text,
  created_at timestamptz,
  is_mine    boolean,
  seen       boolean,
  views      bigint
)
language sql
stable
security definer
set search_path = public
as $$
  select s.id, md5('fw:' || s.phone), s.name, s.kind, s.body, s.bg, s.thumb, s.media_url,
    coalesce((select m.avatar from public.members m where m.phone = s.phone), ''),
    s.created_at,
    (s.phone = p_phone),
    exists (select 1 from public.status_views v where v.status_id = s.id and v.phone = p_phone),
    case when s.phone = p_phone or public.is_admin()
         then (select count(*) from public.status_views v where v.status_id = s.id) end
  from public.statuses s
  where s.created_at > now() - interval '24 hours'
  order by s.created_at asc;
$$;
grant execute on function public.status_feed(text) to anon, authenticated;

-- ---------------------------------------------------------------------
-- 3) كل عملية باسم عضو تتطلب جلسته (الكود السري)
--    نغلف الدوال: الأصلية تصبح <الاسم>__impl، والجديدة تتحقق من الجلسة ثم تستدعيها.
-- ---------------------------------------------------------------------
do $$
declare
  r        record;
  v_oid    oid;
  v_impl   text;
  v_args   text;
  v_ident  text;
  v_res    text;
  v_call   text;
  v_body   text;
  d        record;
begin
  for r in
    select * from (values
      ('get_my_points', 'p_phone'), ('add_members', 'p_sender_phone'), ('claim_reward', 'p_phone'),
      ('my_claims', 'p_phone'), ('ad_action', 'p_phone'), ('ad_comment_add', 'p_phone'),
      ('app_presence', 'p_phone'), ('group_join', 'p_phone'), ('group_leave', 'p_phone'),
      ('group_posts_list', 'p_phone'), ('group_react', 'p_phone'), ('status_add', 'p_phone'),
      ('status_seen', 'p_phone'), ('status_viewers', 'p_phone'), ('status_delete', 'p_phone'),
      ('set_my_avatar', 'p_phone'), ('my_flags', 'p_phone'), ('ad_upload_ticket', 'p_phone'),
      ('user_ad_submit', 'p_phone'), ('my_ads', 'p_phone'), ('my_ad_stop', 'p_phone'),
      ('group_post_add', 'p_phone'), ('group_post_delete_own', 'p_phone'), ('status_upload_ticket', 'p_phone')
    ) t(fname, idarg)
  loop
    v_impl := r.fname || '__impl';
    select p.oid into v_oid from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.proname = r.fname limit 1;
    if v_oid is null then continue; end if;
    -- مغلفة بالفعل؟
    if coalesce(obj_description(v_oid, 'pg_proc'), '') = 'fw-auth-wrapper' then continue; end if;
    -- نسخة قديمة من الأصل (لو أعيد تشغيل ملف قديم): نحذفها
    for d in select p.oid as o from pg_proc p join pg_namespace n on n.oid = p.pronamespace
             where n.nspname = 'public' and p.proname = v_impl loop
      execute format('drop function public.%I(%s)', v_impl, pg_get_function_identity_arguments(d.o));
    end loop;

    v_args  := pg_get_function_arguments(v_oid);
    v_ident := pg_get_function_identity_arguments(v_oid);
    v_res   := pg_get_function_result(v_oid);
    select string_agg(quote_ident(a.name), ', ' order by a.ord) into v_call
      from unnest((select proargnames from pg_proc where oid = v_oid),
                  coalesce((select proargmodes::text[] from pg_proc where oid = v_oid),
                           array_fill('i'::text, array[array_length((select proargnames from pg_proc where oid = v_oid), 1)])))
           with ordinality as a(name, mode, ord)
      where a.mode in ('i', 'b', 'v');

    execute format('alter function public.%I(%s) rename to %I', r.fname, v_ident, v_impl);
    execute format('revoke all on function public.%I(%s) from public, anon, authenticated', v_impl, v_ident);

    v_body := 'begin perform public._require_me(' || quote_ident(r.idarg) || '); ' ||
      case
        when v_res = 'void' then format('perform public.%I(%s); return; ', v_impl, v_call)
        when v_res ilike 'table(%' or v_res ilike 'setof %' then format('return query select * from public.%I(%s); ', v_impl, v_call)
        else format('return public.%I(%s); ', v_impl, v_call)
      end || 'end;';

    execute format('create function public.%I(%s) returns %s language plpgsql security definer set search_path = public as %L',
                   r.fname, v_args, v_res, v_body);
    execute format('comment on function public.%I(%s) is %L', r.fname, v_ident, 'fw-auth-wrapper');
    execute format('revoke all on function public.%I(%s) from public', r.fname, v_ident);
    execute format('grant execute on function public.%I(%s) to anon, authenticated', r.fname, v_ident);
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- 4) صلاحيات دوال الحساب
-- ---------------------------------------------------------------------
revoke all on function public._session_phone()                       from public, anon, authenticated;
revoke all on function public._new_session(text)                     from public, anon, authenticated;
revoke all on function public._account_payload(text, text)           from public, anon, authenticated;
revoke all on function public.account_status(text)                   from public;
revoke all on function public.register_account(text, text, text, text) from public;
revoke all on function public.login_account(text, text)              from public;
revoke all on function public.claim_pin(text, text)                  from public;
revoke all on function public.change_pin(text, text, text)           from public;
revoke all on function public.logout_session()                       from public;
revoke all on function public.admin_reset_pin(text)                  from public;
grant execute on function public._require_me(text)                   to anon, authenticated;
grant execute on function public.account_status(text)                to anon, authenticated;
grant execute on function public.register_account(text, text, text, text) to anon, authenticated;
grant execute on function public.login_account(text, text)           to anon, authenticated;
grant execute on function public.claim_pin(text, text)               to anon, authenticated;
grant execute on function public.change_pin(text, text, text)        to anon, authenticated;
grant execute on function public.logout_session()                    to anon, authenticated;
grant execute on function public.admin_reset_pin(text)               to authenticated;

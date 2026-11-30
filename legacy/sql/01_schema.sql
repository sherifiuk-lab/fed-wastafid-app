-- =====================================================================
--  فيد واستفيد - قاعدة بيانات Supabase
--  الصق الملف كله في: Supabase > SQL Editor > New query > Run
--  آمن لإعادة التشغيل أكثر من مرة (لا يمسح بيانات).
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------
-- 1) الجداول
-- ---------------------------------------------------------------------

-- حسابات الإدارة (تُربط بمستخدمي Supabase Auth)
create table if not exists public.admins (
  user_id uuid primary key references auth.users(id) on delete cascade
);

-- الأعضاء (المسجّلون بأنفسهم + من أضافهم أصدقاؤهم)
create table if not exists public.members (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (char_length(name) between 1 and 80),
  phone       text not null unique check (phone ~ '^01[0125][0-9]{8}$'),
  invited_by  text,
  points      integer not null default 1 check (points >= 0),
  is_new      boolean not null default true,
  created_at  timestamptz not null default now()
);

create table if not exists public.rewards (
  id           uuid primary key default gen_random_uuid(),
  title        text not null,
  description  text not null default '',
  points       integer not null check (points > 0),
  sort_order   integer not null default 0,
  created_at   timestamptz not null default now()
);

-- طلبات الاستبدال (بدون مفتاح أجنبي على العضو حتى لا تضيع عند حذفه)
create table if not exists public.claims (
  id            uuid primary key default gen_random_uuid(),
  member_name   text not null,
  member_phone  text not null,
  reward_id     uuid references public.rewards(id) on delete set null,
  reward_title  text not null,
  points        integer not null,
  status        text not null default 'pending' check (status in ('pending', 'delivered')),
  created_at    timestamptz not null default now(),
  delivered_at  timestamptz
);
create index if not exists claims_phone_idx on public.claims (member_phone);

-- إعلانات تبويب الجوائز (رابط خارجي أو ملف مرفوع على Storage)
create table if not exists public.ads (
  id          uuid primary key default gen_random_uuid(),
  url         text not null,
  link        text not null default '',
  media_type  text not null default '' check (media_type in ('', 'image', 'video')),
  sort_order  integer not null default 0,
  created_at  timestamptz not null default now()
);

-- إعدادات عامة (رقم واتساب الإدارة، رابط الموقع...)
create table if not exists public.settings (
  key    text primary key,
  value  jsonb not null
);

-- إشعارات الإدارة
create table if not exists public.admin_notifications (
  id          uuid primary key default gen_random_uuid(),
  title       text not null,
  body        text not null default '',
  created_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- 2) دالة التحقق من الإدارة
-- ---------------------------------------------------------------------
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.admins where user_id = auth.uid());
$$;

-- ---------------------------------------------------------------------
-- 3) الصلاحيات (Row Level Security)
--    القاعدة: الزائر يقرأ الجوائز والإعلانات والإعدادات فقط.
--    أرقام الأعضاء والطلبات لا يقرؤها إلا الإدارة. أي تسجيل أو طلب
--    من المستخدم يمر عبر الدوال في الخطوة 4.
-- ---------------------------------------------------------------------
alter table public.admins              enable row level security;
alter table public.members             enable row level security;
alter table public.rewards             enable row level security;
alter table public.claims              enable row level security;
alter table public.ads                 enable row level security;
alter table public.settings            enable row level security;
alter table public.admin_notifications enable row level security;

-- admins: لا توجد سياسات = لا وصول مباشر لأحد (الدالة is_admin تكفي)

drop policy if exists "members: admin all" on public.members;
create policy "members: admin all" on public.members
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists "claims: admin all" on public.claims;
create policy "claims: admin all" on public.claims
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists "admin_notifications: admin all" on public.admin_notifications;
create policy "admin_notifications: admin all" on public.admin_notifications
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists "rewards: public read" on public.rewards;
create policy "rewards: public read" on public.rewards
  for select to anon, authenticated using (true);
drop policy if exists "rewards: admin write" on public.rewards;
create policy "rewards: admin write" on public.rewards
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists "ads: public read" on public.ads;
create policy "ads: public read" on public.ads
  for select to anon, authenticated using (true);
drop policy if exists "ads: admin write" on public.ads;
create policy "ads: admin write" on public.ads
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists "settings: public read" on public.settings;
create policy "settings: public read" on public.settings
  for select to anon, authenticated using (true);
drop policy if exists "settings: admin write" on public.settings;
create policy "settings: admin write" on public.settings
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- ---------------------------------------------------------------------
-- 4) دوال المستخدمين (تعمل بصلاحية السيرفر وتتحقق من كل شيء داخلها)
-- ---------------------------------------------------------------------

-- تسجيل عضو جديد (أو إرجاع نقاطه لو كان مسجلاً). لا تغيّر بيانات عضو موجود.
create or replace function public.register_user(
  p_name text,
  p_phone text,
  p_invited_by text default null
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_points integer;
  v_inserted integer;
begin
  if p_phone !~ '^01[0125][0-9]{8}$' then
    raise exception 'رقم الهاتف غير صالح';
  end if;

  insert into public.members (name, phone, invited_by)
  values (left(trim(p_name), 80), p_phone, nullif(left(trim(coalesce(p_invited_by, '')), 120), ''))
  on conflict (phone) do nothing;
  get diagnostics v_inserted = row_count;

  if v_inserted > 0 then
    insert into public.admin_notifications (title, body)
    values ('عضو جديد', left(trim(p_name), 80) || ' (' || p_phone || ') انضم للتطبيق');
  end if;

  select points into v_points from public.members where phone = p_phone;
  return v_points;
end;
$$;

-- معرفة أي الأرقام مسجلة مسبقاً (تعيد الأرقام الموجودة فقط، دون أي بيانات أخرى)
create or replace function public.check_phones(p_phones text[])
returns text[]
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(array_agg(phone), '{}')
  from public.members
  where phone = any(p_phones);
$$;

-- نقاط العضو
create or replace function public.get_my_points(p_phone text)
returns integer
language sql
stable
security definer
set search_path = public
as $$
  select points from public.members where phone = p_phone;
$$;

-- إضافة أصدقاء: نقطة لكل رقم جديد فقط. p_contacts = [{"name":"..","phone":".."}]
create or replace function public.add_members(p_sender_phone text, p_contacts jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_sender   public.members;
  c          jsonb;
  v_phone    text;
  v_name     text;
  v_inserted integer;
  v_added    integer := 0;
  v_points   integer;
begin
  select * into v_sender from public.members where phone = p_sender_phone;
  if not found then
    raise exception 'المرسل غير مسجل';
  end if;
  if jsonb_typeof(p_contacts) <> 'array' or jsonb_array_length(p_contacts) > 200 then
    raise exception 'قائمة الأسماء غير صالحة أو أكبر من 200';
  end if;

  for c in select * from jsonb_array_elements(p_contacts) loop
    v_phone := c ->> 'phone';
    v_name  := coalesce(nullif(trim(c ->> 'name'), ''), 'عضو');
    if v_phone ~ '^01[0125][0-9]{8}$' then
      insert into public.members (name, phone, invited_by)
      values (left(v_name, 80), v_phone, left(v_sender.name || ' (' || v_sender.phone || ')', 120))
      on conflict (phone) do nothing;
      get diagnostics v_inserted = row_count;
      v_added := v_added + v_inserted;
    end if;
  end loop;

  update public.members
     set points = points + v_added
   where phone = p_sender_phone
   returning points into v_points;

  if v_added > 0 then
    insert into public.admin_notifications (title, body)
    values ('قائمة أعضاء جديدة (+' || v_added || ')',
            'المرسل: ' || v_sender.name || ' (' || v_sender.phone || ') أضاف ' || v_added || ' عضو جديد.');
  end if;

  return jsonb_build_object('added', v_added, 'points', v_points);
end;
$$;

-- استبدال جائزة: يتحقق من الرصيد ويخصم النقاط ويسجل الطلب في خطوة واحدة
create or replace function public.claim_reward(p_phone text, p_reward_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_member public.members;
  v_reward public.rewards;
begin
  select * into v_member from public.members where phone = p_phone for update;
  if not found then
    raise exception 'العضو غير مسجل';
  end if;

  select * into v_reward from public.rewards where id = p_reward_id;
  if not found then
    raise exception 'الجائزة غير موجودة';
  end if;

  if v_member.points < v_reward.points then
    raise exception 'رصيدك غير كافٍ';
  end if;

  update public.members set points = points - v_reward.points where id = v_member.id;

  insert into public.claims (member_name, member_phone, reward_id, reward_title, points)
  values (v_member.name, v_member.phone, v_reward.id, v_reward.title, v_reward.points);

  insert into public.admin_notifications (title, body)
  values ('طلب استبدال جديد',
          v_member.name || ' (' || v_member.phone || ') طلب: ' || v_reward.title || ' (' || v_reward.points || ' نقطة)');

  return jsonb_build_object('points', v_member.points - v_reward.points);
end;
$$;

-- سجل استبدالات العضو
create or replace function public.my_claims(p_phone text)
returns table (id uuid, reward_title text, points integer, status text, created_at timestamptz)
language sql
stable
security definer
set search_path = public
as $$
  select c.id, c.reward_title, c.points, c.status, c.created_at
  from public.claims c
  where c.member_phone = p_phone
  order by c.created_at desc
  limit 50;
$$;

revoke all on function public.register_user(text, text, text) from public;
revoke all on function public.check_phones(text[])            from public;
revoke all on function public.get_my_points(text)             from public;
revoke all on function public.add_members(text, jsonb)        from public;
revoke all on function public.claim_reward(text, uuid)        from public;
revoke all on function public.my_claims(text)                 from public;

grant execute on function public.register_user(text, text, text) to anon, authenticated;
grant execute on function public.check_phones(text[])            to anon, authenticated;
grant execute on function public.get_my_points(text)             to anon, authenticated;
grant execute on function public.add_members(text, jsonb)        to anon, authenticated;
grant execute on function public.claim_reward(text, uuid)        to anon, authenticated;
grant execute on function public.my_claims(text)                 to anon, authenticated;

-- ---------------------------------------------------------------------
-- 5) تخزين ملفات الإعلانات (صور وفيديو حتى 50 ميجا في الخطة المجانية)
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'ads', 'ads', true, 52428800,
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif',
        'video/mp4', 'video/webm', 'video/quicktime', 'video/x-matroska', 'video/ogg', 'video/3gpp']
)
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "ads files: public read" on storage.objects;
create policy "ads files: public read" on storage.objects
  for select using (bucket_id = 'ads');

drop policy if exists "ads files: admin insert" on storage.objects;
create policy "ads files: admin insert" on storage.objects
  for insert to authenticated with check (bucket_id = 'ads' and public.is_admin());

drop policy if exists "ads files: admin update" on storage.objects;
create policy "ads files: admin update" on storage.objects
  for update to authenticated using (bucket_id = 'ads' and public.is_admin());

drop policy if exists "ads files: admin delete" on storage.objects;
create policy "ads files: admin delete" on storage.objects
  for delete to authenticated using (bucket_id = 'ads' and public.is_admin());

-- ---------------------------------------------------------------------
-- 6) بيانات أولية
-- ---------------------------------------------------------------------
insert into public.settings (key, value) values
  ('admin_phone', '"447440454592"'::jsonb),
  ('public_url',  '""'::jsonb)
on conflict (key) do nothing;

insert into public.rewards (title, description, points, sort_order)
select * from (values
  ('قسيمة خصم 100 جنيه',   'خصم فوري على عروض مجتمع فيد واستفيد',          5,  1),
  ('باقة عروض VIP شهرية',  'أولوية الحصول على أقوى الخصومات الحصرية',     10, 2),
  ('هدية خاصة من الإدارة', 'هدية مجانية تصلك عند جمع 20 نقطة',            20, 3)
) as v(title, description, points, sort_order)
where not exists (select 1 from public.rewards);

-- ---------------------------------------------------------------------
-- 7) آخر خطوة (يدوية): اجعل حسابك أدمن
--    أولاً: Authentication > Users > Add user (إيميل + باسورد)
--    ثانياً: غيّر الإيميل بالأسفل ونفّذ هذا السطر وحده:
-- ---------------------------------------------------------------------
-- insert into public.admins (user_id)
-- select id from auth.users where email = 'ضع-إيميلك-هنا@example.com';

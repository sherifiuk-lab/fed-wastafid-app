-- =====================================================================
--  فيد واستفيد - تحديث 4: المعلنون + صور البروفايل + تحكم كامل في الجروبات + مصغرات الحالات
--  شغّل قبله التحديثات 1 و 2 و 3.
--  الصق الملف كله في: Supabase > SQL Editor > New query > Run
--  آمن لإعادة التشغيل، ولا يمسح أي بيانات.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1) صورة البروفايل على السيرفر + صلاحية نشر الإعلانات
-- ---------------------------------------------------------------------
alter table public.members add column if not exists avatar        text    not null default '';
alter table public.members add column if not exists can_advertise boolean not null default false;
do $$ begin
  alter table public.members add constraint members_avatar_size check (char_length(avatar) <= 60000);
exception when duplicate_object then null; end $$;

create or replace function public.set_my_avatar(p_phone text, p_avatar text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if coalesce(p_avatar, '') <> '' and p_avatar !~ '^data:image/(jpeg|png|webp);base64,' then
    raise exception 'صورة غير صالحة';
  end if;
  update public.members set avatar = coalesce(p_avatar, '') where phone = p_phone;
end;
$$;

create or replace function public.my_flags(p_phone text)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((select jsonb_build_object('can_advertise', m.can_advertise, 'has_avatar', m.avatar <> '', 'points', m.points)
                   from public.members m where m.phone = p_phone), '{}'::jsonb);
$$;

-- ---------------------------------------------------------------------
-- 2) الإعلانات: صاحب الإعلان + مراجعة الإدارة + المدة بالأسابيع
-- ---------------------------------------------------------------------
alter table public.ads add column if not exists status     text    not null default 'published';
alter table public.ads add column if not exists weeks      integer;
alter table public.ads add column if not exists owner_name text    not null default '';
alter table public.ads add column if not exists owner_key  text    not null default '';
do $$ begin
  alter table public.ads add constraint ads_status_check check (status in ('published', 'pending', 'rejected'));
exception when duplicate_object then null; end $$;

-- رقم صاحب الإعلان في جدول منفصل لا تقرؤه إلا الإدارة
create table if not exists public.ad_owners (
  ad_id  uuid primary key references public.ads(id) on delete cascade,
  phone  text not null
);
alter table public.ad_owners enable row level security;
drop policy if exists "ad_owners: admin all" on public.ad_owners;
create policy "ad_owners: admin all" on public.ad_owners
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists "ads: public read" on public.ads;
create policy "ads: public read" on public.ads
  for select to anon, authenticated
  using ((status = 'published' and (expires_at is null or expires_at > now())) or public.is_admin());

-- تذاكر رفع الملفات للمعلنين (صالحة ساعة واحدة)
create table if not exists public.ad_upload_tickets (
  token      text primary key,
  phone      text not null,
  created_at timestamptz not null default now()
);
alter table public.ad_upload_tickets enable row level security;

create or replace function public.ad_upload_ticket(p_phone text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_token text := replace(gen_random_uuid()::text, '-', '');
begin
  if not exists (select 1 from public.members where phone = p_phone and can_advertise) then
    raise exception 'ليس لديك صلاحية نشر الإعلانات';
  end if;
  delete from public.ad_upload_tickets where created_at < now() - interval '1 day';
  insert into public.ad_upload_tickets (token, phone) values (v_token, p_phone);
  return v_token;
end;
$$;

create or replace function public.ad_ticket_valid(p_token text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.ad_upload_tickets
                 where token = p_token and created_at > now() - interval '1 hour');
$$;

-- المعلن يرفع ملفه داخل ads/u/<التذكرة>/...
drop policy if exists "ads files: advertiser insert" on storage.objects;
create policy "ads files: advertiser insert" on storage.objects
  for insert to anon, authenticated
  with check (
    bucket_id = 'ads'
    and (storage.foldername(name))[1] = 'u'
    and public.ad_ticket_valid((storage.foldername(name))[2])
  );

-- إرسال إعلان للمراجعة (أسبوع / أسبوعين / 4 أسابيع)
create or replace function public.user_ad_submit(
  p_phone text, p_url text, p_media_type text, p_title text, p_description text, p_link text, p_weeks integer)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_member public.members;
  v_id     uuid;
begin
  select * into v_member from public.members where phone = p_phone and can_advertise;
  if not found then
    raise exception 'ليس لديك صلاحية نشر الإعلانات';
  end if;
  if p_weeks not in (1, 2, 4) then
    raise exception 'اختر مدة: أسبوع أو أسبوعين أو 4 أسابيع';
  end if;
  if coalesce(p_url, '') !~ '^https://' then
    raise exception 'رابط الإعلان غير صالح';
  end if;
  if coalesce(p_link, '') <> '' and p_link !~ '^https?://' then
    raise exception 'رابط التوجيه غير صالح';
  end if;
  if (select count(*) from public.ads a join public.ad_owners o on o.ad_id = a.id
      where o.phone = p_phone and a.status = 'pending') >= 5 then
    raise exception 'لديك 5 إعلانات قيد المراجعة، انتظر رد الإدارة';
  end if;

  insert into public.ads (url, link, media_type, title, description, status, weeks, owner_name, owner_key, sort_order)
  values (p_url, coalesce(p_link, ''),
          case when p_media_type in ('image', 'video') then p_media_type else '' end,
          left(trim(coalesce(p_title, '')), 120), left(trim(coalesce(p_description, '')), 2000),
          'pending', p_weeks, v_member.name, md5('fw:' || p_phone), 0)
  returning id into v_id;
  insert into public.ad_owners (ad_id, phone) values (v_id, p_phone);

  insert into public.admin_notifications (title, body)
  values ('إعلان جديد للمراجعة', v_member.name || ' (' || p_phone || ') أرسل إعلاناً لمدة ' || p_weeks || ' أسبوع.');
  return v_id;
end;
$$;

-- إعلاناتي
create or replace function public.my_ads(p_phone text)
returns table (id uuid, url text, media_type text, title text, status text, weeks integer, expires_at timestamptz, created_at timestamptz)
language sql
stable
security definer
set search_path = public
as $$
  select a.id, a.url, a.media_type, a.title, a.status, a.weeks, a.expires_at, a.created_at
  from public.ads a join public.ad_owners o on o.ad_id = a.id
  where o.phone = p_phone
  order by a.created_at desc;
$$;

-- إيقاف أو سحب إعلاني
create or replace function public.my_ad_stop(p_phone text, p_ad_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (select 1 from public.ad_owners where ad_id = p_ad_id and phone = p_phone) then
    raise exception 'لا تملك صلاحية تنفيذ هذه العملية';
  end if;
  delete from public.ads where id = p_ad_id and status in ('pending', 'rejected');
  update public.ads set expires_at = now() where id = p_ad_id and status = 'published';
end;
$$;

-- إحصائيات العروض + صورة صاحب الإعلان
drop function if exists public.ad_feed(text);
create function public.ad_feed(p_phone text default null)
returns table (
  ad_id        uuid,
  views        bigint,
  likes        bigint,
  dislikes     bigint,
  shares       bigint,
  comments     bigint,
  my_reaction  text,
  earned       text[],
  owner_avatar text
)
language sql
stable
security definer
set search_path = public
as $$
  select
    a.id,
    (select count(*) from public.ad_views v     where v.ad_id = a.id),
    (select count(*) from public.ad_reactions r where r.ad_id = a.id and r.kind = 'like'),
    (select count(*) from public.ad_reactions r where r.ad_id = a.id and r.kind = 'dislike'),
    (select count(*) from public.ad_shares s    where s.ad_id = a.id),
    (select count(*) from public.ad_comments c  where c.ad_id = a.id),
    (select r.kind from public.ad_reactions r where r.ad_id = a.id and r.phone = p_phone),
    coalesce((select array_agg(p.action order by p.action) from public.ad_points p
              where p.ad_id = a.id and p.phone = p_phone), '{}'),
    coalesce((select m.avatar from public.ad_owners o join public.members m on m.phone = o.phone
              where o.ad_id = a.id), '')
  from public.ads a
  where a.status = 'published';
$$;

-- التفاعل فقط على الإعلانات المنشورة وغير المنتهية
create or replace function public.ad_action(p_phone text, p_ad_id uuid, p_action text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_awarded integer := 0;
  v_points  integer;
  v_stats   jsonb;
begin
  if not exists (select 1 from public.members where phone = p_phone) then
    raise exception 'سجّل بياناتك أولاً';
  end if;
  if not exists (select 1 from public.ads where id = p_ad_id and status = 'published'
                 and (expires_at is null or expires_at > now())) then
    raise exception 'هذا العرض انتهى أو لم يعد موجوداً';
  end if;

  if p_action = 'view' then
    insert into public.ad_views (ad_id, phone) values (p_ad_id, p_phone) on conflict do nothing;
    v_awarded := public._ad_award(p_phone, p_ad_id, 'view');
  elsif p_action = 'like' then
    insert into public.ad_reactions (ad_id, phone, kind) values (p_ad_id, p_phone, 'like')
    on conflict (ad_id, phone) do update set kind = 'like', created_at = now();
    v_awarded := public._ad_award(p_phone, p_ad_id, 'like');
  elsif p_action = 'dislike' then
    insert into public.ad_reactions (ad_id, phone, kind) values (p_ad_id, p_phone, 'dislike')
    on conflict (ad_id, phone) do update set kind = 'dislike', created_at = now();
  elsif p_action = 'unreact' then
    delete from public.ad_reactions where ad_id = p_ad_id and phone = p_phone;
  elsif p_action = 'share' then
    insert into public.ad_shares (ad_id, phone) values (p_ad_id, p_phone) on conflict do nothing;
    v_awarded := public._ad_award(p_phone, p_ad_id, 'share');
  else
    raise exception 'عملية غير معروفة';
  end if;

  select points into v_points from public.members where phone = p_phone;
  select to_jsonb(f) into v_stats from public.ad_feed(p_phone) f where f.ad_id = p_ad_id;
  return coalesce(v_stats, '{}'::jsonb) || jsonb_build_object('awarded', v_awarded, 'points', v_points);
end;
$$;

-- ---------------------------------------------------------------------
-- 3) الحالات: مصغرة تظهر داخل الدائرة + صورة صاحب الحالة
-- ---------------------------------------------------------------------
alter table public.statuses add column if not exists thumb text not null default '';
do $$ begin
  alter table public.statuses add constraint statuses_thumb_size check (char_length(thumb) <= 40000);
exception when duplicate_object then null; end $$;

drop function if exists public.status_add(text, text, text, text, text);
drop function if exists public.status_add(text, text, text, text, text, text);
create function public.status_add(p_phone text, p_kind text, p_body text, p_bg text, p_image_data text, p_thumb text default '')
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
  if not found then
    raise exception 'سجّل بياناتك أولاً';
  end if;
  if p_kind = 'text' and coalesce(trim(p_body), '') = '' then
    raise exception 'اكتب نص الحالة';
  end if;
  if p_kind = 'image' and coalesce(p_image_data, '') !~ '^data:image/(jpeg|png|webp);base64,' then
    raise exception 'صورة غير صالحة';
  end if;
  if coalesce(p_thumb, '') <> '' and p_thumb !~ '^data:image/(jpeg|png|webp);base64,' then
    raise exception 'صورة غير صالحة';
  end if;
  if (select count(*) from public.statuses where phone = p_phone and created_at > now() - interval '24 hours') >= 15 then
    raise exception 'وصلت للحد الأقصى (15 حالة في اليوم)';
  end if;
  delete from public.statuses where created_at < now() - interval '2 days';
  insert into public.statuses (phone, name, kind, body, bg, image_data, thumb)
  values (p_phone, v_member.name, p_kind, left(trim(coalesce(p_body, '')), 700),
          coalesce(nullif(p_bg, ''), '#00a884'),
          case when p_kind = 'image' then p_image_data else '' end,
          case when p_kind = 'image' then coalesce(p_thumb, '') else '' end)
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
  select s.id, md5('fw:' || s.phone), s.name, s.kind, s.body, s.bg, s.thumb,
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

-- ---------------------------------------------------------------------
-- 4) الجروبات: من يستطيع النشر + منع/طرد/حظر + رسائل الأعضاء
-- ---------------------------------------------------------------------
alter table public.groups        add column if not exists posting text not null default 'admins';
do $$ begin
  alter table public.groups add constraint groups_posting_check check (posting in ('admins', 'all'));
exception when duplicate_object then null; end $$;
alter table public.group_members add column if not exists muted boolean not null default false;
alter table public.group_posts   add column if not exists author_phone text not null default '';
alter table public.group_posts   add column if not exists author_name  text not null default '';
do $$ begin
  alter table public.group_posts add constraint group_posts_image_size check (char_length(image_url) <= 460000);
exception when duplicate_object then null; end $$;

create table if not exists public.group_bans (
  group_id   uuid not null references public.groups(id) on delete cascade,
  phone      text not null,
  created_at timestamptz not null default now(),
  primary key (group_id, phone)
);
alter table public.group_bans enable row level security;
drop policy if exists "group_bans: admin all" on public.group_bans;
create policy "group_bans: admin all" on public.group_bans
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop function if exists public.groups_list(text);
create function public.groups_list(p_phone text default null)
returns table (
  id           uuid,
  name         text,
  description  text,
  image_url    text,
  posting      text,
  created_at   timestamptz,
  members      bigint,
  posts        bigint,
  last_post_at timestamptz,
  joined       boolean,
  muted        boolean,
  banned       boolean
)
language sql
stable
security definer
set search_path = public
as $$
  select g.id, g.name, g.description, g.image_url, g.posting, g.created_at,
    (select count(*) from public.group_members m where m.group_id = g.id),
    (select count(*) from public.group_posts p where p.group_id = g.id),
    (select max(p.created_at) from public.group_posts p where p.group_id = g.id),
    exists (select 1 from public.group_members m where m.group_id = g.id and m.phone = p_phone),
    coalesce((select m.muted from public.group_members m where m.group_id = g.id and m.phone = p_phone), false),
    exists (select 1 from public.group_bans b where b.group_id = g.id and b.phone = p_phone)
  from public.groups g
  order by g.created_at desc;
$$;

create or replace function public.group_join(p_phone text, p_group_id uuid)
returns bigint
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (select 1 from public.members where phone = p_phone) then
    raise exception 'سجّل بياناتك أولاً';
  end if;
  if not exists (select 1 from public.groups where id = p_group_id) then
    raise exception 'هذا الجروب لم يعد موجوداً';
  end if;
  if exists (select 1 from public.group_bans where group_id = p_group_id and phone = p_phone) then
    raise exception 'تم حظرك من هذا الجروب بواسطة الإدارة';
  end if;
  insert into public.group_members (group_id, phone) values (p_group_id, p_phone) on conflict do nothing;
  return (select count(*) from public.group_members where group_id = p_group_id);
end;
$$;

drop function if exists public.group_posts_list(text, uuid);
drop function if exists public.group_posts_admin(uuid);
drop function if exists public._group_posts_rows(uuid, text);
create function public._group_posts_rows(p_group_id uuid, p_phone text)
returns table (
  id            uuid,
  body          text,
  image_url     text,
  created_at    timestamptz,
  pinned        boolean,
  views         bigint,
  reactions     jsonb,
  my_reaction   text,
  author_name   text,
  author_avatar text,
  author_key    text,
  is_mine       boolean
)
language sql
stable
security definer
set search_path = public
as $$
  select p.id, p.body, p.image_url, p.created_at, p.pinned,
    (select count(*) from public.group_post_views v where v.post_id = p.id),
    coalesce((select jsonb_object_agg(x.emoji, x.c) from (
        select r.emoji, count(*) as c from public.group_post_reactions r
        where r.post_id = p.id group by r.emoji) x), '{}'::jsonb),
    (select r.emoji from public.group_post_reactions r where r.post_id = p.id and r.phone = p_phone),
    p.author_name,
    coalesce((select m.avatar from public.members m where m.phone = p.author_phone and p.author_phone <> ''), ''),
    case when p.author_phone = '' then '' else md5('fw:' || p.author_phone) end,
    (p.author_phone <> '' and p.author_phone = p_phone)
  from (select * from public.group_posts gp where gp.group_id = p_group_id
        order by gp.created_at desc limit 150) p
  order by p.created_at asc;
$$;
revoke all on function public._group_posts_rows(uuid, text) from public, anon, authenticated;

create function public.group_posts_list(p_phone text, p_group_id uuid)
returns table (
  id uuid, body text, image_url text, created_at timestamptz, pinned boolean, views bigint,
  reactions jsonb, my_reaction text, author_name text, author_avatar text, author_key text, is_mine boolean
)
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (select 1 from public.group_members where group_id = p_group_id and phone = p_phone) then
    raise exception 'انضم للجروب أولاً لرؤية الرسائل';
  end if;
  insert into public.group_post_views (post_id, phone)
  select gp.id, p_phone from public.group_posts gp where gp.group_id = p_group_id
  on conflict do nothing;
  return query select * from public._group_posts_rows(p_group_id, p_phone);
end;
$$;

create function public.group_posts_admin(p_group_id uuid)
returns table (
  id uuid, body text, image_url text, created_at timestamptz, pinned boolean, views bigint,
  reactions jsonb, my_reaction text, author_name text, author_avatar text, author_key text, is_mine boolean
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'لا تملك صلاحية تنفيذ هذه العملية';
  end if;
  return query select * from public._group_posts_rows(p_group_id, null);
end;
$$;

-- نشر عضو في جروب مفتوح للجميع
create or replace function public.group_post_add(p_phone text, p_group_id uuid, p_body text, p_image text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_member public.members;
  v_gm     public.group_members;
  v_id     uuid;
  v_body   text := left(trim(coalesce(p_body, '')), 4000);
begin
  select * into v_member from public.members where phone = p_phone;
  if not found then raise exception 'سجّل بياناتك أولاً'; end if;
  select * into v_gm from public.group_members where group_id = p_group_id and phone = p_phone;
  if not found then raise exception 'انضم للجروب أولاً'; end if;
  if (select posting from public.groups where id = p_group_id) <> 'all' then
    raise exception 'النشر في هذا الجروب للإدارة فقط';
  end if;
  if v_gm.muted then raise exception 'تم منعك من النشر في هذا الجروب'; end if;
  if coalesce(p_image, '') <> '' and p_image !~ '^data:image/(jpeg|png|webp);base64,' then
    raise exception 'صورة غير صالحة';
  end if;
  if v_body = '' and coalesce(p_image, '') = '' then raise exception 'اكتب رسالة أو اختر صورة'; end if;
  if exists (select 1 from public.group_posts where author_phone = p_phone
             and created_at > now() - interval '5 seconds') then
    raise exception 'انتظر لحظات قبل الإرسال مرة أخرى';
  end if;
  insert into public.group_posts (group_id, body, image_url, author_phone, author_name)
  values (p_group_id, v_body, coalesce(p_image, ''), p_phone, v_member.name)
  returning id into v_id;
  insert into public.group_post_views (post_id, phone) values (v_id, p_phone) on conflict do nothing;
  return v_id;
end;
$$;

create or replace function public.group_post_delete_own(p_phone text, p_post_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from public.group_posts where id = p_post_id and author_phone = p_phone and author_phone <> '';
end;
$$;

-- أعضاء الجروب للإدارة (مع حالة المنع)
drop function if exists public.group_members_admin(uuid);
create function public.group_members_admin(p_group_id uuid)
returns table (name text, phone text, joined_at timestamptz, muted boolean, banned boolean, avatar text)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'لا تملك صلاحية تنفيذ هذه العملية';
  end if;
  return query
    select coalesce(m.name, '—'), gm.phone, gm.joined_at, gm.muted, false, coalesce(m.avatar, '')
    from public.group_members gm
    left join public.members m on m.phone = gm.phone
    where gm.group_id = p_group_id
    union all
    select coalesce(m.name, '—'), b.phone, b.created_at, true, true, coalesce(m.avatar, '')
    from public.group_bans b
    left join public.members m on m.phone = b.phone
    where b.group_id = p_group_id
    order by 5, 3 desc;
end;
$$;

-- ---------------------------------------------------------------------
-- 5) الصلاحيات
-- ---------------------------------------------------------------------
revoke all on function public.set_my_avatar(text, text)                                         from public;
revoke all on function public.my_flags(text)                                                    from public;
revoke all on function public.ad_upload_ticket(text)                                            from public;
revoke all on function public.user_ad_submit(text, text, text, text, text, text, integer)       from public;
revoke all on function public.my_ads(text)                                                      from public;
revoke all on function public.my_ad_stop(text, uuid)                                            from public;
revoke all on function public.ad_feed(text)                                                     from public;
revoke all on function public.ad_action(text, uuid, text)                                       from public;
revoke all on function public.status_add(text, text, text, text, text, text)                    from public;
revoke all on function public.status_feed(text)                                                 from public;
revoke all on function public.groups_list(text)                                                 from public;
revoke all on function public.group_join(text, uuid)                                            from public;
revoke all on function public.group_posts_list(text, uuid)                                      from public;
revoke all on function public.group_posts_admin(uuid)                                           from public;
revoke all on function public.group_post_add(text, uuid, text, text)                            from public;
revoke all on function public.group_post_delete_own(text, uuid)                                 from public;
revoke all on function public.group_members_admin(uuid)                                         from public;

grant execute on function public.ad_ticket_valid(text)                                           to anon, authenticated;
grant execute on function public.set_my_avatar(text, text)                                       to anon, authenticated;
grant execute on function public.my_flags(text)                                                  to anon, authenticated;
grant execute on function public.ad_upload_ticket(text)                                          to anon, authenticated;
grant execute on function public.user_ad_submit(text, text, text, text, text, text, integer)     to anon, authenticated;
grant execute on function public.my_ads(text)                                                    to anon, authenticated;
grant execute on function public.my_ad_stop(text, uuid)                                          to anon, authenticated;
grant execute on function public.ad_feed(text)                                                   to anon, authenticated;
grant execute on function public.ad_action(text, uuid, text)                                     to anon, authenticated;
grant execute on function public.status_add(text, text, text, text, text, text)                  to anon, authenticated;
grant execute on function public.status_feed(text)                                               to anon, authenticated;
grant execute on function public.groups_list(text)                                               to anon, authenticated;
grant execute on function public.group_join(text, uuid)                                          to anon, authenticated;
grant execute on function public.group_posts_list(text, uuid)                                    to anon, authenticated;
grant execute on function public.group_posts_admin(uuid)                                         to authenticated;
grant execute on function public.group_post_add(text, uuid, text, text)                          to anon, authenticated;
grant execute on function public.group_post_delete_own(text, uuid)                               to anon, authenticated;
grant execute on function public.group_members_admin(uuid)                                       to authenticated;

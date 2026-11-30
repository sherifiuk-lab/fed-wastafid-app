-- =====================================================================
--  فيد واستفيد - تحديث 2: عنوان ووصف ووقت انتهاء للعروض + عداد المتصلين + الجروبات
--  شغّل أولاً ملف (supabase_تحديث_التفاعل.sql) إن لم تكن شغّلته، ثم هذا الملف.
--  الصق الملف كله في: Supabase > SQL Editor > New query > Run
--  آمن لإعادة التشغيل، ولا يمسح أي بيانات.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1) العروض: عنوان + وصف + وقت انتهاء النشر
-- ---------------------------------------------------------------------
alter table public.ads add column if not exists title       text not null default '';
alter table public.ads add column if not exists description text not null default '';
alter table public.ads add column if not exists expires_at  timestamptz;

-- الزوار يرون العروض غير المنتهية فقط، والإدارة ترى الكل
drop policy if exists "ads: public read" on public.ads;
create policy "ads: public read" on public.ads
  for select to anon, authenticated
  using (expires_at is null or expires_at > now() or public.is_admin());

-- لا تفاعل ولا نقاط على عرض منتهي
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
  if not exists (select 1 from public.ads where id = p_ad_id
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
-- 2) عداد المسجلين والمتصلين الآن (متصل = فتح التطبيق خلال آخر 5 دقائق)
-- ---------------------------------------------------------------------
alter table public.members add column if not exists last_seen timestamptz;
create index if not exists members_last_seen_idx on public.members (last_seen);

create or replace function public.app_presence(p_phone text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_phone is not null then
    update public.members set last_seen = now()
    where phone = p_phone and (last_seen is null or last_seen < now() - interval '30 seconds');
  end if;
  return jsonb_build_object(
    'members', (select count(*) from public.members),
    'online',  (select count(*) from public.members where last_seen > now() - interval '5 minutes')
  );
end;
$$;

-- ---------------------------------------------------------------------
-- 3) الجروبات: الإدارة تنشئ وتنشر، وأي عضو ينضم ويقرأ فقط
-- ---------------------------------------------------------------------
create table if not exists public.groups (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (char_length(name) between 1 and 80),
  description text not null default '',
  created_at  timestamptz not null default now()
);

create table if not exists public.group_members (
  group_id    uuid not null references public.groups(id) on delete cascade,
  phone       text not null,
  joined_at   timestamptz not null default now(),
  primary key (group_id, phone)
);

create table if not exists public.group_posts (
  id          uuid primary key default gen_random_uuid(),
  group_id    uuid not null references public.groups(id) on delete cascade,
  body        text not null default '' check (char_length(body) <= 4000),
  image_url   text not null default '',
  created_at  timestamptz not null default now(),
  check (body <> '' or image_url <> '')
);
create index if not exists group_posts_group_idx on public.group_posts (group_id, created_at desc);

alter table public.groups        enable row level security;
alter table public.group_members enable row level security;
alter table public.group_posts   enable row level security;

drop policy if exists "groups: public read" on public.groups;
create policy "groups: public read" on public.groups
  for select to anon, authenticated using (true);
drop policy if exists "groups: admin write" on public.groups;
create policy "groups: admin write" on public.groups
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- النشر والحذف في الجروب للإدارة فقط
drop policy if exists "group_posts: admin all" on public.group_posts;
create policy "group_posts: admin all" on public.group_posts
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists "group_members: admin all" on public.group_members;
create policy "group_members: admin all" on public.group_members
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- قائمة الجروبات مع عدد الأعضاء والرسائل وهل العضو منضم
create or replace function public.groups_list(p_phone text default null)
returns table (
  id           uuid,
  name         text,
  description  text,
  created_at   timestamptz,
  members      bigint,
  posts        bigint,
  last_post_at timestamptz,
  joined       boolean
)
language sql
stable
security definer
set search_path = public
as $$
  select g.id, g.name, g.description, g.created_at,
    (select count(*) from public.group_members m where m.group_id = g.id),
    (select count(*) from public.group_posts p where p.group_id = g.id),
    (select max(p.created_at) from public.group_posts p where p.group_id = g.id),
    exists (select 1 from public.group_members m where m.group_id = g.id and m.phone = p_phone)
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
  insert into public.group_members (group_id, phone) values (p_group_id, p_phone) on conflict do nothing;
  return (select count(*) from public.group_members where group_id = p_group_id);
end;
$$;

create or replace function public.group_leave(p_phone text, p_group_id uuid)
returns bigint
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from public.group_members where group_id = p_group_id and phone = p_phone;
  return (select count(*) from public.group_members where group_id = p_group_id);
end;
$$;

-- رسائل الجروب: للأعضاء المنضمين فقط
create or replace function public.group_posts_list(p_phone text, p_group_id uuid)
returns table (id uuid, body text, image_url text, created_at timestamptz)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not exists (select 1 from public.group_members where group_id = p_group_id and phone = p_phone) then
    raise exception 'انضم للجروب أولاً لرؤية الرسائل';
  end if;
  return query
    select p.id, p.body, p.image_url, p.created_at
    from public.group_posts p
    where p.group_id = p_group_id
    order by p.created_at desc
    limit 100;
end;
$$;

revoke all on function public.app_presence(text)            from public;
revoke all on function public.groups_list(text)             from public;
revoke all on function public.group_join(text, uuid)        from public;
revoke all on function public.group_leave(text, uuid)       from public;
revoke all on function public.group_posts_list(text, uuid)  from public;
revoke all on function public.ad_action(text, uuid, text)   from public;

grant execute on function public.app_presence(text)            to anon, authenticated;
grant execute on function public.groups_list(text)             to anon, authenticated;
grant execute on function public.group_join(text, uuid)        to anon, authenticated;
grant execute on function public.group_leave(text, uuid)       to anon, authenticated;
grant execute on function public.group_posts_list(text, uuid)  to anon, authenticated;
grant execute on function public.ad_action(text, uuid, text)   to anon, authenticated;

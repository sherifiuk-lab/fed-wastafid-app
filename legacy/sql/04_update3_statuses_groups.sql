-- =====================================================================
--  فيد واستفيد - تحديث 3: جروبات احترافية + الحالات (24 ساعة)
--  شغّل قبله: supabase_تحديث_التفاعل.sql ثم supabase_تحديث_2_الجروبات.sql
--  الصق الملف كله في: Supabase > SQL Editor > New query > Run
--  آمن لإعادة التشغيل، ولا يمسح أي بيانات.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1) الجروبات: صورة للجروب، تثبيت رسالة، تفاعلات بالإيموجي، عدد المشاهدات
-- ---------------------------------------------------------------------
alter table public.groups      add column if not exists image_url text not null default '';
alter table public.group_posts add column if not exists pinned    boolean not null default false;

create table if not exists public.group_post_reactions (
  post_id    uuid not null references public.group_posts(id) on delete cascade,
  phone      text not null,
  emoji      text not null check (emoji in ('❤️', '👍', '😂', '😮', '😢', '🙏')),
  created_at timestamptz not null default now(),
  primary key (post_id, phone)
);

create table if not exists public.group_post_views (
  post_id    uuid not null references public.group_posts(id) on delete cascade,
  phone      text not null,
  created_at timestamptz not null default now(),
  primary key (post_id, phone)
);

alter table public.group_post_reactions enable row level security;
alter table public.group_post_views     enable row level security;

drop policy if exists "group_post_reactions: admin all" on public.group_post_reactions;
create policy "group_post_reactions: admin all" on public.group_post_reactions
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists "group_post_views: admin all" on public.group_post_views;
create policy "group_post_views: admin all" on public.group_post_views
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- قائمة الجروبات (أضيفت الصورة)
drop function if exists public.groups_list(text);
create function public.groups_list(p_phone text default null)
returns table (
  id           uuid,
  name         text,
  description  text,
  image_url    text,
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
  select g.id, g.name, g.description, g.image_url, g.created_at,
    (select count(*) from public.group_members m where m.group_id = g.id),
    (select count(*) from public.group_posts p where p.group_id = g.id),
    (select max(p.created_at) from public.group_posts p where p.group_id = g.id),
    exists (select 1 from public.group_members m where m.group_id = g.id and m.phone = p_phone)
  from public.groups g
  order by g.created_at desc;
$$;

-- رسائل الجروب مع التفاعلات والمشاهدات (وتسجيل مشاهدة العضو تلقائياً)
create or replace function public._group_posts_rows(p_group_id uuid, p_phone text)
returns table (
  id          uuid,
  body        text,
  image_url   text,
  created_at  timestamptz,
  pinned      boolean,
  views       bigint,
  reactions   jsonb,
  my_reaction text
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
    (select r.emoji from public.group_post_reactions r where r.post_id = p.id and r.phone = p_phone)
  from (select * from public.group_posts gp where gp.group_id = p_group_id
        order by gp.created_at desc limit 150) p
  order by p.created_at asc;
$$;
revoke all on function public._group_posts_rows(uuid, text) from public, anon, authenticated;

drop function if exists public.group_posts_list(text, uuid);
create function public.group_posts_list(p_phone text, p_group_id uuid)
returns table (
  id          uuid,
  body        text,
  image_url   text,
  created_at  timestamptz,
  pinned      boolean,
  views       bigint,
  reactions   jsonb,
  my_reaction text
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

-- نفس القائمة للإدارة (بدون انضمام)
create or replace function public.group_posts_admin(p_group_id uuid)
returns table (
  id          uuid,
  body        text,
  image_url   text,
  created_at  timestamptz,
  pinned      boolean,
  views       bigint,
  reactions   jsonb,
  my_reaction text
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

-- تفاعل العضو على رسالة (p_emoji فارغ = إزالة التفاعل)
create or replace function public.group_react(p_phone text, p_post_id uuid, p_emoji text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_group uuid;
begin
  select group_id into v_group from public.group_posts where id = p_post_id;
  if v_group is null then
    raise exception 'هذه الرسالة لم تعد موجودة';
  end if;
  if not exists (select 1 from public.group_members where group_id = v_group and phone = p_phone) then
    raise exception 'انضم للجروب أولاً';
  end if;
  if coalesce(p_emoji, '') = '' then
    delete from public.group_post_reactions where post_id = p_post_id and phone = p_phone;
  else
    insert into public.group_post_reactions (post_id, phone, emoji) values (p_post_id, p_phone, p_emoji)
    on conflict (post_id, phone) do update set emoji = excluded.emoji, created_at = now();
  end if;
  return jsonb_build_object(
    'reactions', coalesce((select jsonb_object_agg(x.emoji, x.c) from (
        select emoji, count(*) as c from public.group_post_reactions
        where post_id = p_post_id group by emoji) x), '{}'::jsonb),
    'my_reaction', (select emoji from public.group_post_reactions where post_id = p_post_id and phone = p_phone)
  );
end;
$$;

-- أعضاء الجروب (للإدارة فقط)
create or replace function public.group_members_admin(p_group_id uuid)
returns table (name text, phone text, joined_at timestamptz)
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
    select coalesce(m.name, '—'), gm.phone, gm.joined_at
    from public.group_members gm
    left join public.members m on m.phone = gm.phone
    where gm.group_id = p_group_id
    order by gm.joined_at desc;
end;
$$;

-- ---------------------------------------------------------------------
-- 2) الحالات: نص بخلفية ملونة أو صورة، تختفي بعد 24 ساعة
-- ---------------------------------------------------------------------
create table if not exists public.statuses (
  id          uuid primary key default gen_random_uuid(),
  phone       text not null,
  name        text not null,
  kind        text not null check (kind in ('text', 'image')),
  body        text not null default '' check (char_length(body) <= 700),
  bg          text not null default '#00a884' check (bg ~ '^#[0-9a-fA-F]{6}$'),
  image_data  text not null default '' check (char_length(image_data) <= 450000),
  created_at  timestamptz not null default now()
);
create index if not exists statuses_created_idx on public.statuses (created_at desc);
create index if not exists statuses_phone_idx   on public.statuses (phone);

create table if not exists public.status_views (
  status_id   uuid not null references public.statuses(id) on delete cascade,
  phone       text not null,
  created_at  timestamptz not null default now(),
  primary key (status_id, phone)
);

alter table public.statuses     enable row level security;
alter table public.status_views enable row level security;

drop policy if exists "statuses: admin all" on public.statuses;
create policy "statuses: admin all" on public.statuses
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists "status_views: admin all" on public.status_views;
create policy "status_views: admin all" on public.status_views
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- نشر حالة (حد أقصى 15 حالة لكل عضو في 24 ساعة)
create or replace function public.status_add(p_phone text, p_kind text, p_body text, p_bg text, p_image_data text)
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
  if (select count(*) from public.statuses where phone = p_phone and created_at > now() - interval '24 hours') >= 15 then
    raise exception 'وصلت للحد الأقصى (15 حالة في اليوم)';
  end if;

  -- تنظيف الحالات الأقدم من يومين
  delete from public.statuses where created_at < now() - interval '2 days';

  insert into public.statuses (phone, name, kind, body, bg, image_data)
  values (p_phone, v_member.name, p_kind, left(trim(coalesce(p_body, '')), 700),
          coalesce(nullif(p_bg, ''), '#00a884'),
          case when p_kind = 'image' then p_image_data else '' end)
  returning id into v_id;
  return v_id;
end;
$$;

-- حالات آخر 24 ساعة (بدون أرقام الهواتف؛ owner مفتاح مجهول لتجميع حالات نفس الشخص)
create or replace function public.status_feed(p_phone text default null)
returns table (
  id         uuid,
  owner      text,
  name       text,
  kind       text,
  body       text,
  bg         text,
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
  select s.id, md5('fw:' || s.phone), s.name, s.kind, s.body, s.bg, s.created_at,
    (s.phone = p_phone),
    exists (select 1 from public.status_views v where v.status_id = s.id and v.phone = p_phone),
    case when s.phone = p_phone or public.is_admin()
         then (select count(*) from public.status_views v where v.status_id = s.id) end
  from public.statuses s
  where s.created_at > now() - interval '24 hours'
  order by s.created_at asc;
$$;

create or replace function public.status_image(p_id uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select image_data from public.statuses where id = p_id and created_at > now() - interval '24 hours';
$$;

create or replace function public.status_seen(p_phone text, p_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if exists (select 1 from public.members where phone = p_phone)
     and exists (select 1 from public.statuses where id = p_id and phone <> p_phone) then
    insert into public.status_views (status_id, phone) values (p_id, p_phone) on conflict do nothing;
  end if;
end;
$$;

-- من شاهد حالتي (لصاحب الحالة فقط)
create or replace function public.status_viewers(p_phone text, p_id uuid)
returns table (name text, seen_at timestamptz)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not exists (select 1 from public.statuses where id = p_id and phone = p_phone) then
    raise exception 'لا تملك صلاحية تنفيذ هذه العملية';
  end if;
  return query
    select coalesce(m.name, '—'), v.created_at
    from public.status_views v
    left join public.members m on m.phone = v.phone
    where v.status_id = p_id
    order by v.created_at desc;
end;
$$;

create or replace function public.status_delete(p_phone text, p_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from public.statuses where id = p_id and phone = p_phone;
end;
$$;

-- ---------------------------------------------------------------------
-- 3) الصلاحيات
-- ---------------------------------------------------------------------
revoke all on function public.groups_list(text)                         from public;
revoke all on function public.group_posts_list(text, uuid)              from public;
revoke all on function public.group_posts_admin(uuid)                   from public;
revoke all on function public.group_react(text, uuid, text)             from public;
revoke all on function public.group_members_admin(uuid)                 from public;
revoke all on function public.status_add(text, text, text, text, text)  from public;
revoke all on function public.status_feed(text)                         from public;
revoke all on function public.status_image(uuid)                        from public;
revoke all on function public.status_seen(text, uuid)                   from public;
revoke all on function public.status_viewers(text, uuid)                from public;
revoke all on function public.status_delete(text, uuid)                 from public;

grant execute on function public.groups_list(text)                         to anon, authenticated;
grant execute on function public.group_posts_list(text, uuid)              to anon, authenticated;
grant execute on function public.group_posts_admin(uuid)                   to authenticated;
grant execute on function public.group_react(text, uuid, text)             to anon, authenticated;
grant execute on function public.group_members_admin(uuid)                 to authenticated;
grant execute on function public.status_add(text, text, text, text, text)  to anon, authenticated;
grant execute on function public.status_feed(text)                         to anon, authenticated;
grant execute on function public.status_image(uuid)                        to anon, authenticated;
grant execute on function public.status_seen(text, uuid)                   to anon, authenticated;
grant execute on function public.status_viewers(text, uuid)                to anon, authenticated;
grant execute on function public.status_delete(text, uuid)                 to anon, authenticated;

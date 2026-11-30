-- =====================================================================
--  فيد واستفيد - تحديث: تفاعل العروض (إعجاب، عدم إعجاب، مشاهدات، مشاركة، تعليقات)
--  الصق الملف كله في: Supabase > SQL Editor > New query > Run
--  آمن لإعادة التشغيل أكثر من مرة، ولا يمسح أي بيانات موجودة.
--  النقاط: +1 نقطة عن كل (مشاهدة / إعجاب / مشاركة) — مرة واحدة فقط لكل إعلان لكل عضو.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1) الجداول
-- ---------------------------------------------------------------------
create table if not exists public.ad_views (
  ad_id       uuid not null references public.ads(id) on delete cascade,
  phone       text not null,
  created_at  timestamptz not null default now(),
  primary key (ad_id, phone)
);

create table if not exists public.ad_reactions (
  ad_id       uuid not null references public.ads(id) on delete cascade,
  phone       text not null,
  kind        text not null check (kind in ('like', 'dislike')),
  created_at  timestamptz not null default now(),
  primary key (ad_id, phone)
);

create table if not exists public.ad_shares (
  ad_id       uuid not null references public.ads(id) on delete cascade,
  phone       text not null,
  created_at  timestamptz not null default now(),
  primary key (ad_id, phone)
);

create table if not exists public.ad_comments (
  id          uuid primary key default gen_random_uuid(),
  ad_id       uuid not null references public.ads(id) on delete cascade,
  phone       text not null,
  name        text not null,
  body        text not null check (char_length(body) between 1 and 500),
  created_at  timestamptz not null default now()
);
create index if not exists ad_comments_ad_idx on public.ad_comments (ad_id, created_at desc);

-- سجل النقاط المكتسبة من الإعلانات (يمنع تكرار نقطة نفس العملية على نفس الإعلان)
create table if not exists public.ad_points (
  ad_id       uuid not null references public.ads(id) on delete cascade,
  phone       text not null,
  action      text not null check (action in ('view', 'like', 'share')),
  created_at  timestamptz not null default now(),
  primary key (ad_id, phone, action)
);

-- ---------------------------------------------------------------------
-- 2) الصلاحيات: لا قراءة أو كتابة مباشرة للزوار؛ كل شيء عبر الدوال بالأسفل.
--    الإدارة تستطيع حذف التعليقات.
-- ---------------------------------------------------------------------
alter table public.ad_views     enable row level security;
alter table public.ad_reactions enable row level security;
alter table public.ad_shares    enable row level security;
alter table public.ad_comments  enable row level security;
alter table public.ad_points    enable row level security;

drop policy if exists "ad_comments: admin all" on public.ad_comments;
create policy "ad_comments: admin all" on public.ad_comments
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- ---------------------------------------------------------------------
-- 3) الدوال
-- ---------------------------------------------------------------------

-- إحصائيات كل الإعلانات + تفاعل العضو الحالي
create or replace function public.ad_feed(p_phone text default null)
returns table (
  ad_id       uuid,
  views       bigint,
  likes       bigint,
  dislikes    bigint,
  shares      bigint,
  comments    bigint,
  my_reaction text,
  earned      text[]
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
              where p.ad_id = a.id and p.phone = p_phone), '{}')
  from public.ads a;
$$;

-- منح نقطة مرة واحدة فقط لكل (عضو، إعلان، عملية) — دالة داخلية
create or replace function public._ad_award(p_phone text, p_ad_id uuid, p_action text)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ins integer;
begin
  insert into public.ad_points (ad_id, phone, action)
  values (p_ad_id, p_phone, p_action)
  on conflict do nothing;
  get diagnostics v_ins = row_count;
  if v_ins > 0 then
    update public.members set points = points + 1 where phone = p_phone;
  end if;
  return v_ins;
end;
$$;

-- تنفيذ عملية على إعلان: view | like | dislike | unreact | share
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
  if not exists (select 1 from public.ads where id = p_ad_id) then
    raise exception 'هذا العرض لم يعد موجوداً';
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

-- قائمة التعليقات (بالاسم فقط، بدون أرقام الهواتف)
create or replace function public.ad_comments_list(p_ad_id uuid)
returns table (id uuid, name text, body text, created_at timestamptz)
language sql
stable
security definer
set search_path = public
as $$
  select c.id, c.name, c.body, c.created_at
  from public.ad_comments c
  where c.ad_id = p_ad_id
  order by c.created_at desc
  limit 100;
$$;

-- إضافة تعليق (تعليق كل 5 ثوانٍ كحد أقصى لكل عضو لمنع الإزعاج)
create or replace function public.ad_comment_add(p_phone text, p_ad_id uuid, p_body text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_member  public.members;
  v_body    text := left(trim(coalesce(p_body, '')), 500);
  v_comment public.ad_comments;
begin
  select * into v_member from public.members where phone = p_phone;
  if not found then
    raise exception 'سجّل بياناتك أولاً';
  end if;
  if v_body = '' then
    raise exception 'اكتب تعليقك أولاً';
  end if;
  if not exists (select 1 from public.ads where id = p_ad_id) then
    raise exception 'هذا العرض لم يعد موجوداً';
  end if;
  if exists (select 1 from public.ad_comments
             where phone = p_phone and created_at > now() - interval '5 seconds') then
    raise exception 'انتظر لحظات قبل التعليق مرة أخرى';
  end if;

  insert into public.ad_comments (ad_id, phone, name, body)
  values (p_ad_id, p_phone, v_member.name, v_body)
  returning * into v_comment;

  return jsonb_build_object(
    'id', v_comment.id,
    'name', v_comment.name,
    'body', v_comment.body,
    'created_at', v_comment.created_at,
    'comments', (select count(*) from public.ad_comments where ad_id = p_ad_id)
  );
end;
$$;

revoke all on function public.ad_feed(text)                   from public;
revoke all on function public._ad_award(text, uuid, text)      from public, anon, authenticated;
revoke all on function public.ad_action(text, uuid, text)      from public;
revoke all on function public.ad_comments_list(uuid)           from public;
revoke all on function public.ad_comment_add(text, uuid, text) from public;

grant execute on function public.ad_feed(text)                   to anon, authenticated;
grant execute on function public.ad_action(text, uuid, text)      to anon, authenticated;
grant execute on function public.ad_comments_list(uuid)           to anon, authenticated;
grant execute on function public.ad_comment_add(text, uuid, text) to anon, authenticated;

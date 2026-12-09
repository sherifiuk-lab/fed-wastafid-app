-- =====================================================================
-- Migration 36: «خواطر» (text-only posts, like the big social apps, no photos for anyone).
--   posts: up to 500 characters, an optional colour card (short posts, up to 130), a mood,
--     and who sees it: 'public' (every registered member), 'followers', 'private' (me only).
--   post_reactions (like / love, both allowed), post_reads («قرأت»), post_comments (one level
--     of replies, 300 characters), comment_likes, post_reports.
--   daily_questions: «سؤال النهارده» (one a day, in turn).
--   Limits: 5 posts and 30 comments a Cairo day. 5 reports hide a post or comment until an
--   admin looks. Blocked members never see each other's posts or comments.
--   Notifications (category 'posts'): comments and replies; reactions are folded into one
--   unread notice per post («إعجاب من زينب و٣ تانيين»).
--   member_profile(): same arguments, adds posts_count. set_notification_prefs(): same
--   arguments, accepts 'posts'. _erase_member(): also removes posts and everything on them.
-- Re-runnable; nothing is renamed or removed (HANDOFF §0 rule 6).
-- =====================================================================

create table if not exists public.daily_questions (
  id         uuid primary key default gen_random_uuid(),
  body       text not null unique,
  sort       integer not null default 0,
  active     boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.posts (
  id          uuid primary key default gen_random_uuid(),
  author      text not null,
  body        text not null check (char_length(body) between 1 and 500),
  bg          text,
  mood        text,
  visibility  text not null default 'public' check (visibility in ('public', 'followers', 'private')),
  question_id uuid references public.daily_questions (id) on delete set null,
  hidden_at   timestamptz,
  created_at  timestamptz not null default now(),
  edited_at   timestamptz
);
create index if not exists posts_public_idx on public.posts (created_at desc)
  where visibility = 'public' and hidden_at is null;
create index if not exists posts_author_idx on public.posts (author, created_at desc);
create index if not exists posts_question_idx on public.posts (question_id) where question_id is not null;

create table if not exists public.post_reactions (
  post_id    uuid not null references public.posts (id) on delete cascade,
  phone      text not null,
  kind       text not null check (kind in ('like', 'love')),
  created_at timestamptz not null default now(),
  primary key (post_id, phone, kind)
);

create table if not exists public.post_reads (
  post_id    uuid not null references public.posts (id) on delete cascade,
  phone      text not null,
  created_at timestamptz not null default now(),
  primary key (post_id, phone)
);

create table if not exists public.post_comments (
  id         uuid primary key default gen_random_uuid(),
  post_id    uuid not null references public.posts (id) on delete cascade,
  parent_id  uuid references public.post_comments (id) on delete cascade,
  author     text not null,
  body       text not null check (char_length(body) between 1 and 300),
  hidden_at  timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists post_comments_post_idx on public.post_comments (post_id, created_at);
create index if not exists post_comments_author_idx on public.post_comments (author, created_at desc);

create table if not exists public.comment_likes (
  comment_id uuid not null references public.post_comments (id) on delete cascade,
  phone      text not null,
  created_at timestamptz not null default now(),
  primary key (comment_id, phone)
);

create table if not exists public.post_reports (
  id         uuid primary key default gen_random_uuid(),
  post_id    uuid references public.posts (id) on delete cascade,
  comment_id uuid references public.post_comments (id) on delete cascade,
  reporter   text not null,
  reason     text not null default '',
  created_at timestamptz not null default now(),
  constraint post_reports_target check ((post_id is null) <> (comment_id is null))
);
create unique index if not exists post_reports_once_idx
  on public.post_reports (reporter, coalesce(post_id, comment_id));

do $$
declare
  t text;
begin
  foreach t in array array['daily_questions', 'posts', 'post_reactions', 'post_reads', 'post_comments',
                           'comment_likes', 'post_reports'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "%s: admin all" on public.%I', t, t);
    execute format('create policy "%s: admin all" on public.%I for all to authenticated '
                   'using (public.is_admin()) with check (public.is_admin())', t, t);
  end loop;
end $$;

insert into public.daily_questions (body, sort)
select q, n from unnest(array[
  'إيه أحلى حاجة حصلتلك النهارده؟',
  'مين الشخص اللي نفسك تشكره النهارده؟',
  'إيه الحاجة اللي بتفرّحك وهي بسيطة؟',
  'لو تقدر تقول جملة واحدة لنفسك من ١٠ سنين، هتقول إيه؟',
  'إيه أكتر أكلة بتحبها من إيد مامتك؟',
  'إيه الحلم اللي نفسك تحققه السنة دي؟',
  'إيه أحلى نصيحة سمعتها في حياتك؟',
  'إيه المكان اللي بترتاح فيه؟',
  'إيه الأغنية اللي بتحسن مودك على طول؟',
  'احكيلنا موقف ضحّكك جامد.',
  'إيه الحاجة اللي اتعلمتها متأخر وكان نفسك تعرفها بدري؟',
  'مين صاحبك اللي دايمًا جنبك؟ قوله كلمة حلوة.',
  'إيه عادة حلوة نفسك تبدأها؟',
  'إيه أكتر حاجة بتحبها في بلدك أو محافظتك؟',
  'لو معاك يوم إجازة بكرة، هتعمل فيه إيه؟',
  'إيه الدعوة اللي نفسك ربنا يستجيبها؟',
  'إيه أحلى ذكرى من أيام المدرسة؟',
  'إيه الكتاب أو المسلسل اللي أثّر فيك؟',
  'إيه الحاجة اللي بتعملها لما تكون متضايق؟',
  'اكتب كلمة حلوة لحد هيقراها النهارده.',
  'إيه أكتر حاجة بتفتخر بيها في نفسك؟',
  'إيه أحلى هدية جاتلك؟',
  'لو تقدر تتعلم مهارة جديدة في شهر، هتختار إيه؟',
  'إيه الحاجة اللي بتخليك تبتسم أول ما تصحى؟',
  'إيه النصيحة اللي تقولها لحد لسه بادئ شغل؟',
  'مين الشخص اللي بيلهمك؟ وليه؟',
  'إيه أكتر وقت في اليوم بتحبه؟',
  'إيه الحاجة اللي اتغيرت فيك السنة دي؟',
  'لو هتسافر بكرة، تروح فين؟',
  'قول حاجة واحدة إنت ممتن ليها النهارده.'
]) with ordinality as x(q, n)
where not exists (select 1 from public.daily_questions d where d.body = x.q);

-- Who may see a post: me always; others only if it isn't hidden, nobody blocked anybody,
-- the author isn't banned, and it is public or I follow the author.
create or replace function public._post_visible(p_me text, p public.posts)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select case
    when p.author = p_me then true
    when p.hidden_at is not null or p.visibility = 'private' then false
    when exists (select 1 from public.member_blocks b
                  where (b.blocker = p.author and b.blocked = p_me)
                     or (b.blocker = p_me and b.blocked = p.author)) then false
    when exists (select 1 from public.members m
                  where m.phone = p.author and m.banned_until is not null and m.banned_until > now()) then false
    when p.visibility = 'public' then true
    else exists (select 1 from public.member_follows f where f.follower = p_me and f.followee = p.author)
  end;
$$;

create or replace function public._post_bg(p_bg text, p_body text)
returns text
language sql
immutable
set search_path = public
as $$
  select case
    when p_bg is null or char_length(p_body) > 130 then null
    when p_bg ~ '^g[1-8]$' or p_bg ~ '^#[0-9a-f]{6},#[0-9a-f]{6}$' then p_bg
  end;
$$;

create or replace function public._post_mood(p_mood text)
returns text
language sql
immutable
set search_path = public
as $$
  select case when p_mood in ('happy', 'calm', 'grateful', 'motivated', 'loving', 'praying',
                              'thinking', 'tired', 'sad') then p_mood end;
$$;

create or replace function public._post_card(p_me text, p public.posts)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'id', p.id, 'body', p.body, 'bg', p.bg, 'mood', p.mood, 'visibility', p.visibility,
    'created_at', p.created_at, 'edited', p.edited_at is not null, 'mine', p.author = p_me,
    'hidden', p.hidden_at is not null,
    'question', (select q.body from public.daily_questions q where q.id = p.question_id),
    'author', public._member_card(p_me, p.author)
              || jsonb_build_object('advertiser', exists (select 1 from public.ads a
                                                           where a.owner_phone = p.author)),
    'likes', (select count(*) from public.post_reactions r where r.post_id = p.id and r.kind = 'like'),
    'loves', (select count(*) from public.post_reactions r where r.post_id = p.id and r.kind = 'love'),
    'reads', (select count(*) from public.post_reads r where r.post_id = p.id),
    'comments', (select count(*) from public.post_comments c
                  where c.post_id = p.id and c.hidden_at is null
                    and not exists (select 1 from public.member_blocks b
                                     where (b.blocker = c.author and b.blocked = p_me)
                                        or (b.blocker = p_me and b.blocked = c.author))),
    'liked', exists (select 1 from public.post_reactions r where r.post_id = p.id and r.phone = p_me and r.kind = 'like'),
    'loved', exists (select 1 from public.post_reactions r where r.post_id = p.id and r.phone = p_me and r.kind = 'love'),
    'read', exists (select 1 from public.post_reads r where r.post_id = p.id and r.phone = p_me),
    'reactors_count', (select count(distinct r.phone) from public.post_reactions r where r.post_id = p.id),
    'reactors', coalesce((select jsonb_agg(x.name) from (
                   select array_to_string((regexp_split_to_array(trim(m.name), '\s+'))[1:2], ' ') as name
                     from public.post_reactions r join public.members m on m.phone = r.phone
                    where r.post_id = p.id and r.phone <> p_me
                    group by m.phone, m.name
                    order by max(r.created_at) desc limit 2) x), '[]'::jsonb),
    'top_comment', (select jsonb_build_object(
                       'id', c.id, 'body', c.body,
                       'author', array_to_string((regexp_split_to_array(trim(m.name), '\s+'))[1:2], ' '),
                       'author_id', m.id, 'avatar', coalesce(m.avatar, ''))
                      from public.post_comments c join public.members m on m.phone = c.author
                     where c.post_id = p.id and c.parent_id is null and c.hidden_at is null
                       and not exists (select 1 from public.member_blocks b
                                        where (b.blocker = c.author and b.blocked = p_me)
                                           or (b.blocker = p_me and b.blocked = c.author))
                     order by (select count(*) from public.comment_likes l where l.comment_id = c.id) desc,
                              c.created_at
                     limit 1));
$$;

create or replace function public._cairo_day_start()
returns timestamptz
language sql
stable
set search_path = public
as $$
  select (date_trunc('day', now() at time zone 'Africa/Cairo')) at time zone 'Africa/Cairo';
$$;

create or replace function public.posts_feed(
  p_phone text, p_scope text default 'all', p_author uuid default null,
  p_before timestamptz default null, p_limit integer default 20)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_author text;
begin
  perform public._require_me(p_phone);
  if p_author is not null then
    select m.phone into v_author from public.members m where m.id = p_author;
    if v_author is null then
      raise exception 'العضو ده مش متاح';
    end if;
  end if;
  return jsonb_build_object(
    'today', (select count(*) from public.posts p
               where p.visibility = 'public' and p.hidden_at is null and p.created_at >= public._cairo_day_start()),
    'items', coalesce((
      select jsonb_agg(public._post_card(p_phone, x) order by x.created_at desc)
        from public.posts x
       where x.id in (
              select p.id from public.posts p
               where (p_before is null or p.created_at < p_before)
                 and case
                       when v_author is not null then p.author = v_author
                       when p_scope = 'mine' then p.author = p_phone
                       when p_scope = 'following' then
                         p.author in (select f.followee from public.member_follows f where f.follower = p_phone)
                       else p.visibility = 'public'
                     end
                 and public._post_visible(p_phone, p)
               order by p.created_at desc
               limit least(greatest(coalesce(p_limit, 20), 1), 50))), '[]'::jsonb));
end;
$$;

create or replace function public.post_create(
  p_phone text, p_body text, p_visibility text default 'public', p_bg text default null,
  p_mood text default null, p_question uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_body text := btrim(coalesce(p_body, ''));
  v_p    public.posts;
begin
  perform public._require_me(p_phone);
  if v_body = '' then
    raise exception 'اكتب حاجة الأول';
  end if;
  if char_length(v_body) > 500 then
    raise exception 'الخاطرة أطول من ٥٠٠ حرف';
  end if;
  if coalesce(p_visibility, '') not in ('public', 'followers', 'private') then
    raise exception 'اختار مين يشوفها';
  end if;
  if (select count(*) from public.posts p
       where p.author = p_phone and p.created_at >= public._cairo_day_start()) >= 5 then
    raise exception 'كتبت ٥ خواطر النهارده، كمّل بكرة';
  end if;
  insert into public.posts (author, body, bg, mood, visibility, question_id)
  values (p_phone, v_body, public._post_bg(p_bg, v_body), public._post_mood(p_mood), p_visibility,
          (select q.id from public.daily_questions q where q.id = p_question))
  returning * into v_p;
  return public._post_card(p_phone, v_p);
end;
$$;

create or replace function public.post_update(
  p_phone text, p_post uuid, p_body text, p_visibility text, p_bg text default null, p_mood text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_body text := btrim(coalesce(p_body, ''));
  v_p    public.posts;
begin
  perform public._require_me(p_phone);
  select * into v_p from public.posts p where p.id = p_post and p.author = p_phone;
  if not found then
    raise exception 'الخاطرة دي مش متاحة';
  end if;
  if v_body = '' then
    raise exception 'اكتب حاجة الأول';
  end if;
  if char_length(v_body) > 500 then
    raise exception 'الخاطرة أطول من ٥٠٠ حرف';
  end if;
  if coalesce(p_visibility, '') not in ('public', 'followers', 'private') then
    raise exception 'اختار مين يشوفها';
  end if;
  update public.posts p
     set body = v_body, bg = public._post_bg(p_bg, v_body), mood = public._post_mood(p_mood),
         visibility = p_visibility,
         edited_at = case when p.body <> v_body then now() else p.edited_at end
   where p.id = p_post
  returning * into v_p;
  return public._post_card(p_phone, v_p);
end;
$$;

create or replace function public.post_delete(p_phone text, p_post uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public._require_me(p_phone);
  delete from public.posts p where p.id = p_post and p.author = p_phone;
  delete from public.user_notifications n where n.data ->> 'post' = p_post::text;
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public._visible_post(p_phone text, p_post uuid)
returns public.posts
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_p public.posts;
begin
  select * into v_p from public.posts p where p.id = p_post;
  if not found or not public._post_visible(p_phone, v_p) then
    raise exception 'الخاطرة دي مش متاحة';
  end if;
  return v_p;
end;
$$;

create or replace function public._short_name(p_phone text)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select array_to_string((regexp_split_to_array(trim(m.name), '\s+'))[1:2], ' ')
    from public.members m where m.phone = p_phone;
$$;

create or replace function public.post_react(p_phone text, p_post uuid, p_kind text, p_on boolean default true)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_p    public.posts;
  v_n    integer;
  v_last text;
  v_id   uuid;
  v_title text;
begin
  perform public._require_me(p_phone);
  v_p := public._visible_post(p_phone, p_post);
  if coalesce(p_kind, '') not in ('like', 'love') then
    raise exception 'نوع التفاعل مش معروف';
  end if;
  if not coalesce(p_on, true) then
    delete from public.post_reactions r where r.post_id = p_post and r.phone = p_phone and r.kind = p_kind;
    return public._post_card(p_phone, v_p);
  end if;
  insert into public.post_reactions (post_id, phone, kind) values (p_post, p_phone, p_kind)
  on conflict do nothing;
  if found and v_p.author <> p_phone then
    -- One unread notice per post, updated as more people react.
    select count(distinct r.phone) into v_n from public.post_reactions r
     where r.post_id = p_post and r.phone <> v_p.author;
    v_last := public._short_name(p_phone);
    v_title := 'إعجاب من ' || v_last
               || case when v_n = 2 then ' وواحد كمان'
                       when v_n > 2 then ' و' || (v_n - 1)::text || ' كمان' else '' end
               || case when p_kind = 'love' then ' ❤️' else ' 👍' end;
    update public.user_notifications n
       set title = v_title, created_at = now()
     where n.id = (select u.id from public.user_notifications u
                    where u.phone = v_p.author and u.read_at is null
                      and u.data ->> 'post' = p_post::text and u.data ? 'reactions'
                    order by u.created_at desc limit 1)
    returning n.id into v_id;
    if v_id is null then
      perform public._notify(v_p.author, 'system', v_title, '«' || left(v_p.body, 70) || '»',
        jsonb_build_object('post', p_post, 'reactions', true, 'route', '/khawater/' || p_post::text),
        true);
    end if;
  end if;
  return public._post_card(p_phone, v_p);
end;
$$;

create or replace function public.post_mark_read(p_phone text, p_post uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_p public.posts;
begin
  perform public._require_me(p_phone);
  v_p := public._visible_post(p_phone, p_post);
  if v_p.author <> p_phone then
    insert into public.post_reads (post_id, phone) values (p_post, p_phone) on conflict do nothing;
  end if;
  return public._post_card(p_phone, v_p);
end;
$$;

create or replace function public.post_detail(p_phone text, p_post uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_p public.posts;
begin
  perform public._require_me(p_phone);
  v_p := public._visible_post(p_phone, p_post);
  return public._post_card(p_phone, v_p) || jsonb_build_object(
    'thread', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', c.id, 'parent_id', c.parent_id, 'body', c.body, 'created_at', c.created_at,
               'author', public._member_card(p_phone, c.author),
               'is_author', c.author = v_p.author,
               'mine', c.author = p_phone,
               'can_delete', c.author = p_phone or v_p.author = p_phone,
               'likes', (select count(*) from public.comment_likes l where l.comment_id = c.id),
               'liked', exists (select 1 from public.comment_likes l where l.comment_id = c.id and l.phone = p_phone))
             order by c.created_at)
        from public.post_comments c
       where c.post_id = p_post and c.hidden_at is null
         and not exists (select 1 from public.member_blocks b
                          where (b.blocker = c.author and b.blocked = p_phone)
                             or (b.blocker = p_phone and b.blocked = c.author))
         and (c.parent_id is null or exists (select 1 from public.post_comments pc
                                              where pc.id = c.parent_id and pc.hidden_at is null))), '[]'::jsonb));
end;
$$;

create or replace function public.post_comment(p_phone text, p_post uuid, p_body text, p_parent uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_p      public.posts;
  v_body   text := btrim(coalesce(p_body, ''));
  v_parent public.post_comments;
  v_id     uuid;
  v_name   text;
begin
  perform public._require_me(p_phone);
  v_p := public._visible_post(p_phone, p_post);
  if v_body = '' then
    raise exception 'اكتب تعليق الأول';
  end if;
  if char_length(v_body) > 300 then
    raise exception 'التعليق أطول من ٣٠٠ حرف';
  end if;
  if (select count(*) from public.post_comments c
       where c.author = p_phone and c.created_at >= public._cairo_day_start()) >= 30 then
    raise exception 'علّقت كتير النهارده، كمّل بكرة';
  end if;
  if p_parent is not null then
    select * into v_parent from public.post_comments c where c.id = p_parent and c.post_id = p_post;
    if not found then
      raise exception 'التعليق ده مش موجود';
    end if;
    if v_parent.parent_id is not null then           -- replies stay one level deep
      select * into v_parent from public.post_comments c where c.id = v_parent.parent_id;
    end if;
  end if;
  insert into public.post_comments (post_id, parent_id, author, body)
  values (p_post, v_parent.id, p_phone, v_body)
  returning id into v_id;

  v_name := public._short_name(p_phone);
  if v_p.author <> p_phone then
    perform public._notify(v_p.author, 'system', 'تعليق من ' || v_name || ' 💬', '«' || left(v_body, 80) || '»',
      jsonb_build_object('post', p_post, 'comment', v_id, 'route', '/khawater/' || p_post::text), true);
  end if;
  if v_parent.id is not null and v_parent.author <> p_phone and v_parent.author <> v_p.author then
    perform public._notify(v_parent.author, 'system', 'رد من ' || v_name || ' ↩️', '«' || left(v_body, 80) || '»',
      jsonb_build_object('post', p_post, 'comment', v_id, 'route', '/khawater/' || p_post::text), true);
  end if;
  return public.post_detail(p_phone, p_post);
end;
$$;

create or replace function public.comment_delete(p_phone text, p_comment uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public._require_me(p_phone);
  delete from public.post_comments c
   using public.posts p
   where c.id = p_comment and p.id = c.post_id and (c.author = p_phone or p.author = p_phone);
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.comment_like(p_phone text, p_comment uuid, p_on boolean default true)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_c public.post_comments;
begin
  perform public._require_me(p_phone);
  select * into v_c from public.post_comments c where c.id = p_comment and c.hidden_at is null;
  if not found then
    raise exception 'التعليق ده مش موجود';
  end if;
  perform public._visible_post(p_phone, v_c.post_id);
  if coalesce(p_on, true) then
    insert into public.comment_likes (comment_id, phone) values (p_comment, p_phone) on conflict do nothing;
  else
    delete from public.comment_likes l where l.comment_id = p_comment and l.phone = p_phone;
  end if;
  return jsonb_build_object(
    'likes', (select count(*) from public.comment_likes l where l.comment_id = p_comment),
    'liked', coalesce(p_on, true));
end;
$$;

-- Who reacted (anyone who sees the post), and who read it (the author only).
create or replace function public.post_people(p_phone text, p_post uuid, p_kind text default 'reactions')
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_p public.posts;
begin
  perform public._require_me(p_phone);
  v_p := public._visible_post(p_phone, p_post);
  if p_kind = 'reads' then
    if v_p.author <> p_phone then
      raise exception 'قايمة اللي قرأوا بيشوفها صاحب الخاطرة بس';
    end if;
    return coalesce((
      select jsonb_agg(public._member_card(p_phone, r.phone) order by r.created_at desc)
        from (select * from public.post_reads x where x.post_id = p_post order by x.created_at desc limit 300) r
       where not exists (select 1 from public.member_blocks b
                          where (b.blocker = r.phone and b.blocked = p_phone)
                             or (b.blocker = p_phone and b.blocked = r.phone))), '[]'::jsonb);
  end if;
  return coalesce((
    select jsonb_agg(public._member_card(p_phone, r.phone) || jsonb_build_object('me', r.phone = p_phone, 'kinds', r.kinds)
                     order by r.at desc)
      from (select x.phone, jsonb_agg(x.kind order by x.kind) as kinds, max(x.created_at) as at
              from public.post_reactions x where x.post_id = p_post
             group by x.phone order by max(x.created_at) desc limit 300) r
     where not exists (select 1 from public.member_blocks b
                        where (b.blocker = r.phone and b.blocked = p_phone)
                           or (b.blocker = p_phone and b.blocked = r.phone))), '[]'::jsonb);
end;
$$;

create or replace function public.post_report(p_phone text, p_post uuid default null, p_comment uuid default null,
                                              p_reason text default '')
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_post uuid := p_post;
begin
  perform public._require_me(p_phone);
  if (p_post is null) = (p_comment is null) then
    raise exception 'اختار خاطرة أو تعليق';
  end if;
  if p_comment is not null then
    select c.post_id into v_post from public.post_comments c where c.id = p_comment;
  end if;
  perform public._visible_post(p_phone, v_post);
  insert into public.post_reports (post_id, comment_id, reporter, reason)
  values (p_post, p_comment, p_phone, left(coalesce(p_reason, ''), 200))
  on conflict do nothing;
  -- 5 different members: hidden until an admin looks.
  if p_post is not null and (select count(*) from public.post_reports r where r.post_id = p_post) >= 5 then
    update public.posts set hidden_at = coalesce(hidden_at, now()) where id = p_post;
  end if;
  if p_comment is not null and (select count(*) from public.post_reports r where r.comment_id = p_comment) >= 5 then
    update public.post_comments set hidden_at = coalesce(hidden_at, now()) where id = p_comment;
  end if;
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.daily_question(p_phone text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_q public.daily_questions;
  v_n integer;
begin
  perform public._require_me(p_phone);
  select count(*) into v_n from public.daily_questions q where q.active;
  if v_n = 0 then
    return null;
  end if;
  select * into v_q from public.daily_questions q where q.active
   order by q.sort, q.created_at, q.id
  offset (((now() at time zone 'Africa/Cairo')::date - date '2026-01-01') % v_n) limit 1;
  return jsonb_build_object(
    'id', v_q.id, 'body', v_q.body,
    'answers', (select count(*) from public.posts p
                 where p.question_id = v_q.id and p.created_at >= public._cairo_day_start()
                   and p.visibility = 'public' and p.hidden_at is null),
    'answered', exists (select 1 from public.posts p
                         where p.question_id = v_q.id and p.author = p_phone
                           and p.created_at >= public._cairo_day_start()),
    'faces', coalesce((
      select jsonb_agg(public._member_card(p_phone, x.author))
        from (select p.author, max(p.created_at) as at from public.posts p
               where p.question_id = v_q.id and p.created_at >= public._cairo_day_start()
                 and p.visibility = 'public' and p.hidden_at is null and p.author <> p_phone
               group by p.author order by max(p.created_at) desc limit 3) x), '[]'::jsonb));
end;
$$;

-- Admin: reported or recent posts and comments (never «ليّا بس» posts).
create or replace function public.admin_posts(p_filter text default 'reported')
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
    'posts', coalesce((
      select jsonb_agg(x order by x.reports desc, x.created_at desc) from (
        select p.id, p.body, p.bg, p.visibility, p.created_at, p.hidden_at is not null as hidden,
               m.name as author, m.phone,
               (select count(*) from public.post_reports r where r.post_id = p.id) as reports,
               (select coalesce(jsonb_agg(distinct r.reason) filter (where r.reason <> ''), '[]'::jsonb)
                  from public.post_reports r where r.post_id = p.id) as reasons
          from public.posts p join public.members m on m.phone = p.author
         where p.visibility <> 'private'
           and case when p_filter = 'recent' then p.created_at > now() - interval '7 days'
                    when p_filter = 'hidden' then p.hidden_at is not null
                    else exists (select 1 from public.post_reports r where r.post_id = p.id) end
         order by p.created_at desc limit 100) x), '[]'::jsonb),
    'comments', coalesce((
      select jsonb_agg(x order by x.reports desc, x.created_at desc) from (
        select c.id, c.post_id, c.body, c.created_at, c.hidden_at is not null as hidden,
               m.name as author, m.phone,
               (select count(*) from public.post_reports r where r.comment_id = c.id) as reports
          from public.post_comments c join public.members m on m.phone = c.author
         where case when p_filter = 'hidden' then c.hidden_at is not null
                    when p_filter = 'recent' then false
                    else exists (select 1 from public.post_reports r where r.comment_id = c.id) end
         order by c.created_at desc limit 100) x), '[]'::jsonb));
end;
$$;

create or replace function public.admin_hide_post(p_post uuid, p_hide boolean)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_p public.posts;
begin
  if not public.is_admin() then
    raise exception 'لا تملك صلاحية تنفيذ هذه العملية';
  end if;
  update public.posts set hidden_at = case when p_hide then coalesce(hidden_at, now()) end
   where id = p_post returning * into v_p;
  if p_hide and v_p.id is not null then
    perform public._notify(v_p.author, 'system', 'خاطرتك اتخفت',
      'الإدارة خفت خاطرة «' || left(v_p.body, 50) || '» لأنها مخالفة لقواعد المجتمع.',
      jsonb_build_object('route', '/khawater'), false);
  end if;
  if not p_hide then
    delete from public.post_reports r where r.post_id = p_post;
  end if;
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.admin_hide_comment(p_comment uuid, p_hide boolean)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'لا تملك صلاحية تنفيذ هذه العملية';
  end if;
  update public.post_comments set hidden_at = case when p_hide then coalesce(hidden_at, now()) end
   where id = p_comment;
  if not p_hide then
    delete from public.post_reports r where r.comment_id = p_comment;
  end if;
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public._notif_category(p_kind text, p_data jsonb)
returns text
language sql
immutable
set search_path = public
as $$
  select case
    when coalesce(p_data, '{}'::jsonb) ? 'post' then 'posts'
    when coalesce(p_data, '{}'::jsonb) ? 'follow' then 'follows'
    when p_kind = 'draw_win' then 'system'
    when p_kind like 'draw\_%' then 'draws'
    when p_kind = 'points' then 'points'
    when p_kind = 'ad_new' or coalesce(p_data, '{}'::jsonb) ? 'offer' then 'offers'
    when coalesce(p_data, '{}'::jsonb) ?| array['greeting', 'reminder', 'birthday'] then 'birthday'
    else 'system'
  end;
$$;

create or replace function public.set_notification_prefs(
  p_phone text, p_muted text[], p_quiet_on boolean, p_quiet_from integer, p_quiet_to integer)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public._require_me(p_phone);
  if p_quiet_from is null or p_quiet_to is null
     or p_quiet_from not between 0 and 1439 or p_quiet_to not between 0 and 1439 then
    raise exception 'الوقت مش صحيح';
  end if;
  insert into public.member_notification_prefs as p (phone, muted, quiet_on, quiet_from, quiet_to, updated_at)
  values (p_phone,
          coalesce((select array_agg(distinct x) from unnest(coalesce(p_muted, '{}')) x
                     where x in ('follows', 'posts', 'draws', 'points', 'offers', 'birthday')), '{}'),
          coalesce(p_quiet_on, false), p_quiet_from, p_quiet_to, now())
  on conflict (phone) do update
     set muted = excluded.muted, quiet_on = excluded.quiet_on, quiet_from = excluded.quiet_from,
         quiet_to = excluded.quiet_to, updated_at = now();
  return public.my_notification_prefs(p_phone);
end;
$$;


create or replace function public.member_profile(p_phone text, p_target uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_t public.members;
begin
  perform public._require_me(p_phone);
  select * into v_t from public.members m where m.id = p_target;
  if not found or v_t.pin_hash is null
     or (v_t.banned_until is not null and v_t.banned_until > now() and v_t.phone <> p_phone)
     or exists (select 1 from public.member_blocks b
                 where (b.blocker = v_t.phone and b.blocked = p_phone)
                    or (b.blocker = p_phone and b.blocked = v_t.phone)) then
    raise exception 'العضو ده مش متاح';
  end if;
  return public._member_card(p_phone, v_t.phone) || jsonb_build_object(
    'me', v_t.phone = p_phone,
    'joined_at', coalesce(v_t.registered_at, v_t.created_at),
    'birthday', (coalesce(v_t.show_birthday_badge, false) and v_t.birth_month is not null
                 and public._next_birthday(v_t.birth_day, v_t.birth_month, public._cairo_today()) = public._cairo_today()),
    'followers_count', (select count(*) from public.member_follows f where f.followee = v_t.phone),
    'following_count', (select count(*) from public.member_follows f where f.follower = v_t.phone),
    'posts_count', (select count(*) from public.posts x where x.author = v_t.phone and public._post_visible(p_phone, x)),
    'tree', coalesce((
      select jsonb_agg(public._member_card(p_phone, x.phone) || jsonb_build_object('me', x.phone = p_phone)
                       order by (x.phone = p_phone) desc, x.at desc)
        from (select m.phone, coalesce(m.registered_at, m.created_at) as at
                from public.members m
               where m.phone <> v_t.phone and m.pin_hash is not null
                 and (m.banned_until is null or m.banned_until < now())
                 and (m.invited_by like '%(' || v_t.phone || ')'
                      or m.phone in (select r.new_phone from public.referral_signups r
                                      where r.inviter_phone = v_t.phone))
                 and not exists (select 1 from public.member_blocks b
                                  where (b.blocker = p_phone and b.blocked = m.phone)
                                     or (b.blocker = m.phone and b.blocked = p_phone))
               order by coalesce(m.registered_at, m.created_at) desc
               limit 300) x), '[]'::jsonb));
end;
$$;


create or replace function public._erase_member(p_phone text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from public.member_sessions    where phone = p_phone;
  delete from public.push_tokens        where phone = p_phone;
  delete from public.user_notifications where phone = p_phone;
  delete from public.daily_checkins     where phone = p_phone;
  delete from public.presence_days      where phone = p_phone;
  delete from public.birthday_gifts     where phone = p_phone;
  delete from public.birthday_cheers    where phone = p_phone;
  delete from public.challenge_awards   where phone = p_phone;
  delete from public.streak_freezes     where phone = p_phone;
  delete from public.birthday_wishes    where phone = p_phone;
  delete from public.points_ledger      where phone = p_phone;
  delete from public.member_follows     where follower = p_phone or followee = p_phone;
  delete from public.member_blocks      where blocker = p_phone or blocked = p_phone;
  delete from public.follow_notices     where follower = p_phone or followee = p_phone;
  delete from public.member_notification_prefs where phone = p_phone;
  delete from public.post_reports       where reporter = p_phone;
  delete from public.comment_likes      where phone = p_phone;
  delete from public.post_comments      where author = p_phone;
  delete from public.post_reads         where phone = p_phone;
  delete from public.post_reactions     where phone = p_phone;
  delete from public.posts              where author = p_phone;
  delete from public.device_uses        where phone = p_phone;
  delete from public.follows            where follower_phone = p_phone or advertiser_phone = p_phone;
  delete from public.coupon_redemptions where phone = p_phone;
  delete from public.coupons            where owner_phone = p_phone;
  delete from public.ads                where owner_phone = p_phone;
  delete from public.ad_upload_tickets  where phone = p_phone;
  delete from public.reward_requests    where owner_phone = p_phone;
  update public.rewards set owner_phone = null where owner_phone = p_phone;
  delete from public.contacts           where owner_phone = p_phone;
  delete from public.ad_opens           where sharer_phone = p_phone;
  delete from public.referral_signups   where new_phone = p_phone or inviter_phone = p_phone;
  delete from public.draw_entries
   where phone = p_phone
     and round_id in (select r.id from public.draw_rounds r where r.status in ('open', 'counting'));
  delete from public.claims             where member_phone = p_phone;
  delete from public.members            where phone = p_phone;
end;
$$;


revoke execute on function public._post_visible(text, public.posts) from public, anon, authenticated;
revoke execute on function public._post_bg(text, text) from public, anon, authenticated;
revoke execute on function public._post_mood(text) from public, anon, authenticated;
revoke execute on function public._post_card(text, public.posts) from public, anon, authenticated;
revoke execute on function public._cairo_day_start() from public, anon, authenticated;
revoke execute on function public._visible_post(text, uuid) from public, anon, authenticated;
revoke execute on function public._short_name(text) from public, anon, authenticated;
do $$
declare
  f text;
begin
  foreach f in array array[
    'posts_feed(text, text, uuid, timestamptz, integer)',
    'post_create(text, text, text, text, text, uuid)',
    'post_update(text, uuid, text, text, text, text)',
    'post_delete(text, uuid)',
    'post_react(text, uuid, text, boolean)',
    'post_mark_read(text, uuid)',
    'post_detail(text, uuid)',
    'post_comment(text, uuid, text, uuid)',
    'comment_delete(text, uuid)',
    'comment_like(text, uuid, boolean)',
    'post_people(text, uuid, text)',
    'post_report(text, uuid, uuid, text)',
    'daily_question(text)'] loop
    execute format('revoke execute on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to anon, authenticated', f);
  end loop;
  foreach f in array array['admin_posts(text)', 'admin_hide_post(uuid, boolean)', 'admin_hide_comment(uuid, boolean)'] loop
    execute format('revoke execute on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

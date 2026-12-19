-- «حالات», second step:
--   * the admin sets how long a story stays (1 hour to 30 days; 24 hours until changed). The
--     new length applies to live stories too.
--   * the admin pins up to 3 stories to the front of the row; a pinned story stays until it is
--     unpinned (or hidden).
--   * a story also goes into «خواطر» as a reel post (tall, 9:16), unless the member unticks it.
--     The post is a normal post (reactions, comments, reports) that outlives the story.
--
--   _story_hours()            the length in hours (settings.story_hours).
--   admin_story_settings()    {hours, pinned, max_pinned}; admin_set_story_hours() changes it.
--   admin_pin_story()         pin or unpin.
--   posts.reel_*              the reel's file; _post_card() sends it as 'reel'.
-- Re-runnable.

alter table public.stories add column if not exists pinned_at timestamptz;
alter table public.stories add column if not exists post_id uuid references public.posts (id) on delete set null;
create index if not exists stories_pinned_idx on public.stories (pinned_at desc) where pinned_at is not null;
create index if not exists stories_post_idx on public.stories (post_id) where post_id is not null;

alter table public.posts add column if not exists reel_url text not null default '';
alter table public.posts add column if not exists reel_type text not null default '';
alter table public.posts add column if not exists reel_poster text not null default '';
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'posts_reel_type') then
    alter table public.posts add constraint posts_reel_type
      check (reel_type in ('', 'image', 'video') and (reel_url = '' or reel_url ~ '^https://'));
  end if;
end $$;
alter table public.posts drop constraint if exists posts_body_or_image;
alter table public.posts add constraint posts_body_or_image
  check (char_length(body) <= 500 and (char_length(body) >= 1 or image_url <> '' or reel_url <> ''));

create or replace function public._story_hours()
returns integer
language sql
stable
security definer
set search_path = public
as $$
  select least(greatest(public._setting_int('story_hours', 24), 1), 720);
$$;

create or replace function public._story_author(p_phone text)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
           'id', m.id,
           'name', array_to_string((regexp_split_to_array(trim(m.name), '\s+'))[1:2], ' '),
           'avatar', coalesce(m.avatar, ''))
    from public.members m where m.phone = p_phone;
$$;

-- Pinned stories stay past their end.
create or replace function public._story_visible(p_me text, s public.stories)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select case
    when s.author = p_me then s.expires_at > now() or s.pinned_at is not null
    when s.hidden_at is not null or (s.expires_at <= now() and s.pinned_at is null) then false
    when exists (select 1 from public.member_blocks b
                  where (b.blocker = s.author and b.blocked = p_me)
                     or (b.blocker = p_me and b.blocked = s.author)) then false
    when exists (select 1 from public.members m
                  where m.phone = s.author and m.banned_until is not null and m.banned_until > now()) then false
    else true
  end;
$$;

create or replace function public._story_item(p_me text, s public.stories)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'id', s.id, 'url', s.media_url, 'type', s.media_type, 'poster', s.poster_url,
    'w', s.width, 'h', s.height, 'caption', s.caption, 'created_at', s.created_at,
    'expires_at', s.expires_at, 'pinned', s.pinned_at is not null, 'post_id', s.post_id,
    'seen', s.author = p_me or exists (select 1 from public.story_views v where v.story_id = s.id and v.phone = p_me),
    'views', case when s.author = p_me
                  then (select count(*) from public.story_views v where v.story_id = s.id) end);
$$;

drop function if exists public.story_create(text, text, text, integer, integer, text, text);
create or replace function public.story_create(
  p_phone text, p_url text, p_type text, p_w integer default 0, p_h integer default 0,
  p_poster text default null, p_caption text default null, p_post boolean default true)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_caption text := btrim(coalesce(p_caption, ''));
  v_poster  text := btrim(coalesce(p_poster, ''));
  v_w       integer := least(greatest(coalesce(p_w, 0), 0), 8000);
  v_h       integer := least(greatest(coalesce(p_h, 0), 0), 8000);
  v_post    uuid;
  v_s       public.stories;
begin
  if p_phone is null then
    raise exception 'انتهت الجلسة، سجّل الدخول مرة أخرى' using errcode = '28000';
  end if;
  perform public._require_me(p_phone);
  if coalesce(p_type, '') not in ('image', 'video') then
    raise exception 'نوع الملف غير مدعوم';
  end if;
  if not public._story_media_ok(p_phone, p_url) then
    raise exception 'الملف ماوصلش، ارفعه تاني';
  end if;
  if v_poster <> '' and not public._story_media_ok(p_phone, v_poster) then
    v_poster := '';
  end if;
  if char_length(v_caption) > 150 then
    raise exception 'الكلام أطول من ١٥٠ حرف';
  end if;
  if (select count(*) from public.stories s
       where s.author = p_phone and s.created_at > now() - interval '24 hours') >= 10 then
    raise exception 'نزّلت ١٠ حالات النهارده، جرّب بكرة';
  end if;
  if coalesce(p_post, true) then
    -- The photo (or the video's still) is also the post's picture, so older app versions show it.
    insert into public.posts (author, body, visibility, image_url, image_w, image_h,
                              reel_url, reel_type, reel_poster)
    values (p_phone, v_caption, 'public', case when p_type = 'image' then p_url else v_poster end,
            v_w, v_h, p_url, p_type, v_poster)
    returning id into v_post;
  end if;
  insert into public.stories (author, media_url, media_type, poster_url, width, height, caption,
                              expires_at, post_id)
  values (p_phone, p_url, p_type, v_poster, v_w, v_h, v_caption,
          now() + make_interval(hours => public._story_hours()), v_post)
  returning * into v_s;
  return public._story_item(p_phone, v_s);
end;
$$;

-- Pinned ones first (one card each), then one card per member: mine, unseen, following, newest.
create or replace function public.stories_feed(p_phone text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_pins jsonb;
  v_rest jsonb;
begin
  perform public._require_me(p_phone);
  select coalesce(jsonb_agg(jsonb_build_object(
           'key', 'pin-' || s.id,
           'author', public._story_author(s.author),
           'mine', s.author = p_phone,
           'pinned', true,
           'all_seen', s.author = p_phone or exists (
             select 1 from public.story_views v where v.story_id = s.id and v.phone = p_phone),
           'items', jsonb_build_array(public._story_item(p_phone, s))) order by s.pinned_at desc), '[]'::jsonb)
    into v_pins
    from (select * from public.stories s
           where s.pinned_at is not null and s.hidden_at is null
             and public._story_visible(p_phone, s)
           order by s.pinned_at desc limit 3) s;

  select coalesce(jsonb_agg(g.card order by g.mine desc, g.all_seen, g.following desc, g.latest desc), '[]'::jsonb)
    into v_rest
    from (
      select s.author = p_phone as mine,
             exists (select 1 from public.member_follows f
                      where f.follower = p_phone and f.followee = s.author) as following,
             max(s.created_at) as latest,
             bool_and(s.author = p_phone or exists (
               select 1 from public.story_views v where v.story_id = s.id and v.phone = p_phone)) as all_seen,
             jsonb_build_object(
               'key', 'm-' || (public._story_author(s.author) ->> 'id'),
               'author', public._story_author(s.author),
               'mine', s.author = p_phone,
               'pinned', false,
               'all_seen', bool_and(s.author = p_phone or exists (
                 select 1 from public.story_views v where v.story_id = s.id and v.phone = p_phone)),
               'items', jsonb_agg(public._story_item(p_phone, s) order by s.created_at)) as card
        from public.stories s
       where s.expires_at > now() and s.pinned_at is null
         and public._story_visible(p_phone, s)
       group by s.author
       order by (s.author = p_phone) desc, max(s.created_at) desc
       limit 60) g;
  return v_pins || v_rest;
end;
$$;

create or replace function public.admin_story_settings()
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
    'hours', public._story_hours(),
    'pinned', (select count(*) from public.stories s where s.pinned_at is not null and s.hidden_at is null),
    'max_pinned', 3);
end;
$$;

create or replace function public.admin_set_story_hours(p_hours integer)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'لا تملك صلاحية تنفيذ هذه العملية';
  end if;
  if coalesce(p_hours, 0) not between 1 and 720 then
    raise exception 'المدة من ساعة لحد ٣٠ يوم';
  end if;
  insert into public.settings (key, value) values ('story_hours', to_jsonb(p_hours))
  on conflict (key) do update set value = excluded.value;
  -- Live stories (and those that ended less than 2 days ago) follow the new length.
  update public.stories
     set expires_at = created_at + make_interval(hours => p_hours)
   where expires_at > now() - interval '2 days';
  return public.admin_story_settings();
end;
$$;

create or replace function public.admin_pin_story(p_story uuid, p_pin boolean)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_s public.stories;
begin
  if not public.is_admin() then
    raise exception 'لا تملك صلاحية تنفيذ هذه العملية';
  end if;
  perform pg_advisory_xact_lock(hashtext('fw:stories:pin'));
  select * into v_s from public.stories where id = p_story for update;
  if not found then
    raise exception 'الحالة دي مش موجودة';
  end if;
  if coalesce(p_pin, false) then
    if v_s.pinned_at is null then
      if v_s.hidden_at is not null then
        raise exception 'رجّع الحالة الأول وبعدين ثبّتها';
      end if;
      if (select count(*) from public.stories s
           where s.pinned_at is not null and s.hidden_at is null) >= 3 then
        raise exception 'فيه ٣ حالات مثبّتة، شيل واحدة الأول';
      end if;
      update public.stories set pinned_at = clock_timestamp() where id = p_story;
    end if;
  else
    update public.stories set pinned_at = null where id = p_story;
  end if;
  return public.admin_story_settings();
end;
$$;

create or replace function public.admin_hide_story(p_story uuid, p_hide boolean)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'لا تملك صلاحية تنفيذ هذه العملية';
  end if;
  update public.stories
     set hidden_at = case when coalesce(p_hide, true) then coalesce(hidden_at, now()) end,
         pinned_at = case when coalesce(p_hide, true) then null else pinned_at end
   where id = p_story;
  if not found then
    raise exception 'الحالة دي مش موجودة';
  end if;
  if not coalesce(p_hide, true) then
    delete from public.story_reports where story_id = p_story;
  end if;
  return jsonb_build_object('hidden', coalesce(p_hide, true));
end;
$$;

create or replace function public.admin_stories(p_filter text default 'reported')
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
  return coalesce((
    select jsonb_agg(x order by x.reports desc, x.created_at desc) from (
      select s.id, s.media_url as url, s.media_type as type, s.poster_url as poster, s.caption,
             s.created_at, s.expires_at, s.hidden_at is not null as hidden,
             s.pinned_at is not null as pinned,
             m.name as author, m.phone,
             (select count(*) from public.story_reports r where r.story_id = s.id) as reports,
             (select count(*) from public.story_views v where v.story_id = s.id) as views
        from public.stories s join public.members m on m.phone = s.author
       where case when p_filter = 'recent' then s.created_at > now() - interval '2 days'
                                                  or s.expires_at > now()
                  when p_filter = 'hidden' then s.hidden_at is not null
                  when p_filter = 'pinned' then s.pinned_at is not null
                  else exists (select 1 from public.story_reports r where r.story_id = s.id) end
       order by s.created_at desc limit 100) x), '[]'::jsonb);
end;
$$;

create or replace function public._stories_cleanup()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  n integer;
begin
  delete from public.stories where expires_at < now() - interval '2 days' and pinned_at is null;
  get diagnostics n = row_count;
  return n;
end;
$$;

-- Posts carry their reel.
create or replace function public._post_card(p_me text, p public.posts)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'id', p.id, 'body', p.body, 'bg', p.bg, 'mood', p.mood, 'visibility', p.visibility,
    'image', p.image_url, 'image_w', p.image_w, 'image_h', p.image_h,
    'reel', case when p.reel_url <> '' then jsonb_build_object(
              'url', p.reel_url, 'type', p.reel_type, 'poster', p.reel_poster) end,
    'views', p.views,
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
                    and public._comment_seen(p_me, c, p.author)
                    and not exists (select 1 from public.member_blocks b
                                     where (b.blocker = c.author and b.blocked = p_me)
                                        or (b.blocker = p_me and b.blocked = c.author))),
    'my_reaction', (select r.kind from public.post_reactions r where r.post_id = p.id and r.phone = p_me limit 1),
    'reaction_counts', coalesce((select jsonb_object_agg(x.kind, x.n) from (
                          select r.kind, count(*) as n from public.post_reactions r
                           where r.post_id = p.id group by r.kind) x), '{}'::jsonb),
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

revoke execute on function
  public._story_hours(),
  public._story_author(text),
  public._story_visible(text, public.stories),
  public._story_item(text, public.stories),
  public._stories_cleanup(),
  public._post_card(text, public.posts),
  public.story_create(text, text, text, integer, integer, text, text, boolean),
  public.stories_feed(text),
  public.admin_story_settings(),
  public.admin_set_story_hours(integer),
  public.admin_pin_story(uuid, boolean),
  public.admin_hide_story(uuid, boolean),
  public.admin_stories(text)
from public, anon, authenticated;

grant execute on function
  public.story_create(text, text, text, integer, integer, text, text, boolean),
  public.stories_feed(text)
to anon, authenticated;
grant execute on function
  public.admin_story_settings(),
  public.admin_set_story_hours(integer),
  public.admin_pin_story(uuid, boolean),
  public.admin_hide_story(uuid, boolean),
  public.admin_stories(text)
to authenticated;

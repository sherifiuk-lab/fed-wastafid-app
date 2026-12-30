-- Old videos and photos leave by themselves, OFF until the owner says so. Re-runnable.
--
--   settings.media_cleanup_on  0 = nothing below does anything; 1 = on. Also the emergency stop.
--   settings.media_video_days  a خاطرة with a video goes after 14 days; media_photo_days: a photo, 30.
--
-- Each night: _media_tell() tells the authors three days ahead, _media_posts_go() deletes the posts
-- they were told about (words, comments and all; the points stay), the bucket is read again
-- (_media_scan_start), and _media_sweep_start() asks the site to delete the files nothing shows any
-- more (functions/api/media/clean.ts). Posts of words only, and posts the admin pinned, never go.

insert into public.settings (key, value) values
  ('media_cleanup_on', '0'::jsonb), ('media_video_days', '14'::jsonb), ('media_photo_days', '30'::jsonb)
on conflict (key) do nothing;

alter table public.posts add column if not exists goes_told_at timestamptz;
create table if not exists public.media_sweeps (
  id         uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  files      integer not null default 0,
  bytes      bigint not null default 0
);
alter table public.media_sweeps enable row level security;
revoke all on public.media_sweeps from public, anon, authenticated;

create or replace function public._media_cleanup_on()
returns boolean language sql stable security definer set search_path = public as $$
  select public._setting_int('media_cleanup_on', 0) = 1;
$$;

-- When a post's time is up, whether or not its author knows yet. Null: it stays.
create or replace function public._post_due_at(p public.posts)
returns timestamptz language sql stable security definer set search_path = public as $$
  select case
    when p.pinned_at is not null or (p.image_url = '' and p.reel_url = '') then null
    when p.reel_url <> '' and p.reel_type = 'video'
      then p.created_at + make_interval(days => greatest(7, public._setting_int('media_video_days', 14)))
    else p.created_at + make_interval(days => greatest(7, public._setting_int('media_photo_days', 30)))
  end;
$$;

-- What its author sees: never sooner than three days after they were told.
create or replace function public._post_goes_at(p public.posts)
returns timestamptz language sql stable security definer set search_path = public as $$
  -- greatest() skips a null: a post pinned after the notice must be ruled out by itself.
  select case when p.goes_told_at is not null and public._post_due_at(p) is not null
                   and public._media_cleanup_on()
              then greatest(public._post_due_at(p), p.goes_told_at + interval '3 days') end;
$$;

-- One notice an author a night, however many posts.
create or replace function public._media_tell()
returns integer language plpgsql volatile security definer set search_path = public as $$
declare
  r record;
  n integer := 0;
begin
  if not public._media_cleanup_on() then
    return 0;
  end if;
  for r in
    with told as (
      update public.posts p set goes_told_at = now()
       where p.goes_told_at is null and (p.image_url <> '' or p.reel_url <> '')
         and p.created_at < now() - interval '4 days'
         and public._post_due_at(p) < now() + interval '3 days'
      returning p.id, p.author
    )
    select t.author, count(*) as n, (array_agg(t.id))[1] as post from told t group by t.author
  loop
    perform public._notify(r.author, 'system', '⏳ خواطر قديمة هتتمسح بعد 3 أيام',
      case when r.n = 1 then 'عندك خاطرة فيها فيديو أو صورة قديمة. لو عايزها، افتحها وحمّلها.'
           else 'عندك ' || r.n || ' خواطر فيها فيديوهات أو صور قديمة. لو عايزهم، افتحهم وحمّلهم.' end,
      case when r.n = 1 then jsonb_build_object('route', '/khawater/' || r.post, 'post', r.post)
           else jsonb_build_object('route', '/khawater?show=mine') end, true);
    n := n + r.n;
  end loop;
  return n;
end;
$$;

create or replace function public._media_posts_go()
returns integer language plpgsql volatile security definer set search_path = public as $$
declare
  v_ids uuid[];
begin
  if not public._media_cleanup_on() then
    return 0;
  end if;
  v_ids := array(select p.id from public.posts p
     where p.goes_told_at < now() - interval '3 days' and public._post_goes_at(p) <= now()
     order by p.created_at limit 1000);
  delete from public.posts where id = any (v_ids);
  -- As when a member deletes one (post_delete): no notice may open a post that is gone.
  delete from public.user_notifications n where n.data ->> 'post' = any (v_ids::text[]);
  return cardinality(v_ids);
end;
$$;

-- Files in the last list of the bucket that nothing shows. Three days for a file still on its way
-- into a post.
create or replace function public._media_left_behind()
returns table (path text, bytes bigint) language sql stable security definer set search_path = public as $$
  select m.path, m.bytes from public.media_files m
   where m.uploaded_at < now() - interval '3 days' and m.path = public._media_path(m.path)
     and not exists (select 1 from public._media_used() u where u.path = m.path);
$$;

create or replace function public._media_sweep_start(p_site text default 'https://rontab.com')
returns uuid language plpgsql volatile security definer set search_path = public as $$
declare
  v_id uuid;
begin
  if not public._media_cleanup_on()
     or not exists (select 1 from public.media_scans s where s.finished_at > now() - interval '6 hours') then
    return null;
  end if;
  -- More than half of everything at once means something is wrong here, not that it is old.
  if (select count(*) from public._media_left_behind()) * 2 > (select count(*) from public.media_files) then
    raise warning 'media cleanup stopped: too many files to delete';
    return null;
  end if;
  insert into public.media_sweeps default values returning id into v_id;
  if to_regprocedure('net.http_post(text,jsonb,jsonb,jsonb,integer)') is not null then
    execute 'select net.http_post(url := $1, body := $2, headers := $3, timeout_milliseconds := 60000)'
      using rtrim(p_site, '/') || '/api/media/clean', jsonb_build_object('ticket', v_id),
            '{"Content-Type": "application/json"}'::jsonb;
  end if;
  return v_id;
end;
$$;

-- The site, with that ticket: p_done = the files it has just deleted; gives back the next ones.
create or replace function public.media_sweep_step(p_ticket uuid, p_done text[] default '{}')
returns text[] language plpgsql volatile security definer set search_path = public as $$
declare
  v_n     integer;
  v_bytes bigint;
begin
  perform 1 from public.media_sweeps s
    where s.id = p_ticket and s.created_at > now() - interval '15 minutes' for update;
  if not found or not public._media_cleanup_on() then
    raise exception 'not allowed';
  end if;
  with gone as (
    delete from public.media_files m using public._media_left_behind() l
     where m.path = l.path and m.path = any (coalesce(p_done, '{}')) returning m.bytes
  ) select count(*), coalesce(sum(bytes), 0) into v_n, v_bytes from gone;
  update public.media_sweeps set files = files + v_n, bytes = bytes + v_bytes where id = p_ticket;
  return array(select l.path from public._media_left_behind() l order by l.path limit 500);
end;
$$;

-- Old notices: 90 days as before; 30 once the cleanup is on.
create or replace function public._prune_notifications()
returns void language sql volatile security definer set search_path = public as $$
  delete from public.user_notifications
   where created_at < now() - make_interval(days => case when public._media_cleanup_on() then 30 else 90 end);
$$;

-- Videos after p_video_days, photos after p_photo_days, seen p_ahead days from now. Pinned posts
-- are counted on their own lines: they stay.
create or replace function public._media_trial(
  p_ahead integer default 0, p_video_days integer default 14, p_photo_days integer default 30)
returns table (what text, items bigint, files bigint, mb numeric)
language sql stable security definer set search_path = public as $$
  with old as (
    select p.*,
           case when p.reel_type = 'video' and p.reel_url <> '' then 'video' else 'photo' end as kind,
           case when p.pinned_at is not null then 'pinned'
                else 'go' end as fate
      from public.posts p
     where p.image_url <> '' or p.reel_url <> ''
  ), due as (
    select * from old o
     where o.created_at < now() + make_interval(days => p_ahead)
             - make_interval(days => case o.kind when 'video' then p_video_days else p_photo_days end)
  ), due_files as (
    select distinct d.kind, d.fate, public._media_path(u) as path
      from due d, unnest(array[d.image_url, d.reel_url, d.reel_poster, d.share_image]) u
  )
  select case d.fate when 'go' then 'delete: ' else 'keep (' || d.fate || '): ' end || d.kind,
         count(*),
         (select count(*) from due_files f join public.media_files m using (path)
           where f.kind = d.kind and f.fate = d.fate),
         (select round(coalesce(sum(m.bytes), 0) / 1048576.0, 1) from due_files f join public.media_files m using (path)
           where f.kind = d.kind and f.fate = d.fate)
    from due d group by d.fate, d.kind
  union all
  select 'left behind: nothing shows them', count(*), count(*), round(coalesce(sum(m.bytes), 0) / 1048576.0, 1)
    from public.media_files m
   where m.uploaded_at < now() - interval '2 days' and m.path = public._media_path(m.path)
     and not exists (select 1 from public._media_used() u where u.path = m.path)
  union all
  select 'all files', count(*), count(*), round(coalesce(sum(m.bytes), 0) / 1048576.0, 1) from public.media_files m
  order by 1;
$$;

-- goes_at: only for its author, once told.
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
    'shares', (select count(*) from public.post_shares s where s.post_id = p.id),
    'created_at', p.created_at, 'edited', p.edited_at is not null, 'mine', p.author = p_me,
    'hidden', p.hidden_at is not null,
    'goes_at', case when p.author = p_me then public._post_goes_at(p) end,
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

revoke all on function public._media_cleanup_on(), public._post_due_at(public.posts), public._post_goes_at(public.posts),
  public._media_tell(), public._media_posts_go(), public._media_left_behind(), public._media_sweep_start(text),
  public.media_sweep_step(uuid, text[]), public._prune_notifications(),
  public._media_trial(integer, integer, integer), public._post_card(text, public.posts)
  from public, anon, authenticated;
grant execute on function public.media_sweep_step(uuid, text[]) to anon, authenticated;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('fw-media-tell', '10 15 * * *', 'select public._media_tell()');
    perform cron.schedule('fw-media-posts-go', '45 1 * * *', 'select public._media_posts_go()');
    perform cron.schedule('fw-media-scan', '55 1 * * *',
      'select public._media_scan_start() where public._media_cleanup_on()');
    perform cron.schedule('fw-media-sweep', '5 2 * * *', 'select public._media_sweep_start()');
    perform cron.schedule('fw-prune-notifications', '17 3 * * *', 'select public._prune_notifications()');
  end if;
end $$;
notify pgrst, 'reload schema';

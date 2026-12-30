-- Before anything old is deleted: a look at what the files on Cloudflare weigh and what would go.
-- Read only: nothing here deletes a post or a file. Re-runnable.
--
--   _media_scan_start()   (SQL editor) hands out a one-time ticket and asks the site to read the
--                         list of files in the bucket (functions/api/media/scan.ts).
--   media_scan_page()     the site brings the list back, a page at a time, with that ticket.
--   _media_trial()        what would go, in how many days, and its size.

create table if not exists public.media_scans (
  id          uuid primary key default gen_random_uuid(),
  created_at  timestamptz not null default now(),
  finished_at timestamptz
);
create table if not exists public.media_files (
  path        text primary key,
  bytes       bigint not null,
  uploaded_at timestamptz not null,
  scan_id     uuid not null
);
alter table public.media_scans enable row level security;
alter table public.media_files enable row level security;
revoke all on public.media_scans, public.media_files from public, anon, authenticated;

create or replace function public._media_scan_start(p_site text default 'https://rontab.com')
returns uuid language plpgsql volatile security definer set search_path = public as $$
declare
  v_id uuid;
begin
  insert into public.media_scans default values returning id into v_id;
  if to_regprocedure('net.http_post(text,jsonb,jsonb,jsonb,integer)') is not null then
    execute 'select net.http_post(url := $1, body := $2, headers := $3, timeout_milliseconds := 60000)'
      using rtrim(p_site, '/') || '/api/media/scan', jsonb_build_object('ticket', v_id),
            '{"Content-Type": "application/json"}'::jsonb;
  end if;
  return v_id;
end;
$$;

-- p_files: [{path, bytes, at}]. With an empty list it only checks the ticket.
create or replace function public.media_scan_page(p_ticket uuid, p_files jsonb, p_done boolean)
returns void language plpgsql volatile security definer set search_path = public as $$
begin
  perform 1 from public.media_scans s
    where s.id = p_ticket and s.finished_at is null and s.created_at > now() - interval '15 minutes'
    for update;
  if not found then
    raise exception 'not allowed';
  end if;
  if jsonb_typeof(p_files) is distinct from 'array' or jsonb_array_length(p_files) > 1000 then
    raise exception 'bad list';
  end if;
  insert into public.media_files (path, bytes, uploaded_at, scan_id)
  select distinct on (f ->> 'path') f ->> 'path', (f ->> 'bytes')::bigint, (f ->> 'at')::timestamptz, p_ticket
    from jsonb_array_elements(p_files) f
   where length(f ->> 'path') between 1 and 300
  on conflict (path) do update
    set bytes = excluded.bytes, uploaded_at = excluded.uploaded_at, scan_id = excluded.scan_id;
  if p_done then
    update public.media_scans set finished_at = now() where id = p_ticket;
    delete from public.media_files where scan_id <> p_ticket;
  end if;
end;
$$;

create or replace function public._media_path(p_url text)
returns text language sql immutable set search_path = public as $$
  select substring(p_url from '(?:members|admin)/[0-9a-f-]{36}\.[a-z0-9]{2,4}');
$$;

-- Every uploaded file something still shows.
create or replace function public._media_used()
returns table (path text) language sql stable security definer set search_path = public as $$
  select distinct x.path from (
    select public._media_path(u) as path from public.posts p,
      unnest(array[p.image_url, p.reel_url, p.reel_poster, p.share_image]) u
    union all select public._media_path(u) from public.stories s, unnest(array[s.media_url, s.poster_url]) u
    union all select public._media_path(u) from public.ads a, unnest(array[a.url, a.poster_url]) u
    union all select public._media_path(u) from public.members m, unnest(array[m.avatar, m.avatar_hd]) u
              where u not like 'data:%'
    union all select public._media_path(s.value #>> '{}') from public.settings s
  ) x where x.path is not null;
$$;

-- Videos after p_video_days, photos after p_photo_days, seen p_ahead days from now. Pinned posts,
-- advertisers' posts and pieces of broadcasts are counted on their own lines: they would stay.
create or replace function public._media_trial(
  p_ahead integer default 0, p_video_days integer default 14, p_photo_days integer default 30)
returns table (what text, items bigint, files bigint, mb numeric)
language sql stable security definer set search_path = public as $$
  with old as (
    select p.*,
           case when p.reel_type = 'video' and p.reel_url <> '' then 'video' else 'photo' end as kind,
           case when p.pinned_at is not null then 'pinned'
                when p.reel_url <> '' and (p.body like 'من البث المباشر: %' or p.body like 'مقطع من البث المباشر%')
                  and exists (select 1 from public.live_streams s where s.host = p.author and s.clips > 0) then 'broadcast'
                when exists (select 1 from public.ads a where a.owner_phone = p.author) then 'advertiser'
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

revoke all on function public._media_scan_start(text), public.media_scan_page(uuid, jsonb, boolean),
  public._media_path(text), public._media_used(), public._media_trial(integer, integer, integer)
  from public, anon, authenticated;
grant execute on function public.media_scan_page(uuid, jsonb, boolean) to anon, authenticated;
notify pgrst, 'reload schema';

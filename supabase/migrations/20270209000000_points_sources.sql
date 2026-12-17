-- «مصادر النقاط»: the admin turns each way of earning points on or off, and «خواطر» earn points.
--  * settings points_on_<source> (1 = on, the default; 0 = off) for every source below.
--  * A source that is off gives nothing: a BEFORE UPDATE trigger on members drops any increase
--    whose reason is that source, so every RPC (old app versions too) is covered in one place.
--  * New sources: a «خاطرة» (points_per_post, 5), a comment on someone else's post
--    (points_per_comment, 3) and sharing a public post (points_per_post_share, 3). Each pays once
--    per post per member, up to khawater_daily_points_cap (30) a Cairo day.
--  * _points_today (the shared daily cap of link opens, sign-ups, numbers and shares) leaves out
--    a source that is off: its rows still say what it would have paid, but nothing was credited.

-- Every source the admin controls: its setting for the amount and that setting's default.
create or replace function public._points_sources()
returns jsonb
language sql
stable security definer
set search_path to 'public'
as $$
  select jsonb_agg(jsonb_build_object(
           'key', s.key,
           'on', public._setting_int('points_on_' || s.key, 1) = 1,
           'points', greatest(0, public._setting_int(s.amount_key, s.def)))
         order by s.ord)
    from (values (1, 'contacts', 'points_per_contact', 1),
                 (2, 'share', 'points_per_share', 1),
                 (3, 'link_open', 'points_per_open', 1),
                 (4, 'referral', 'points_per_signup', 5),
                 (5, 'checkin', 'points_per_checkin', 1),
                 (6, 'presence', 'presence_points', 1),
                 (7, 'birthday', 'birthday_points', 5),
                 (8, 'birthday_gift', 'birthday_gift_points', 10),
                 (9, 'post', 'points_per_post', 5),
                 (10, 'comment', 'points_per_comment', 3),
                 (11, 'post_share', 'points_per_post_share', 3)) as s(ord, key, amount_key, def);
$$;

-- For the app: which sources pay now, and how much.
create or replace function public.points_sources()
returns jsonb
language sql
stable security definer
set search_path to 'public'
as $$ select public._points_sources(); $$;

create or replace function public._points_on(p_key text)
returns boolean
language sql
stable security definer
set search_path to 'public'
as $$ select public._setting_int('points_on_' || p_key, 1) = 1; $$;

-- A source that is off adds nothing to the balance.
create or replace function public._points_gate()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_reason text;
begin
  if new.points > old.points then
    v_reason := public._points_reason(false, old.pin_hash is null);
    if v_reason in ('contacts', 'share', 'link_open', 'referral', 'checkin', 'presence', 'birthday',
                    'birthday_gift', 'post', 'comment', 'post_share')
       and not public._points_on(v_reason) then
      new.points := old.points;
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists members_points_gate on public.members;
create trigger members_points_gate
  before update of points on public.members
  for each row execute function public._points_gate();

-- Today's points from the sources that share daily_points_cap; a source that is off counts 0.
create or replace function public._points_today(p_phone text)
returns integer
language sql
stable security definer
set search_path to 'public'
as $$
  select (case when public._points_on('link_open') then
            coalesce((select sum(o.awarded) from public.ad_opens o
                       where o.sharer_phone = p_phone
                         and (o.created_at at time zone 'Africa/Cairo')::date = public._cairo_today()), 0)
          else 0 end
        + case when public._points_on('referral') then
            coalesce((select sum(r.awarded) from public.referral_signups r
                       where r.inviter_phone = p_phone
                         and (r.created_at at time zone 'Africa/Cairo')::date = public._cairo_today()), 0)
          else 0 end
        + case when public._points_on('contacts') then
            coalesce((select sum(a.awarded) from public.contact_awards a
                       where a.sender_phone = p_phone and a.day = public._cairo_today()), 0)
          else 0 end
        + case when public._points_on('share') then
            coalesce((select sum(s.awarded) from public.share_awards s
                       where s.phone = p_phone
                         and (s.created_at at time zone 'Africa/Cairo')::date = public._cairo_today()), 0)
          else 0 end)::integer;
$$;

-- «خواطر» points: once per (member, kind, post).
create table if not exists public.khawater_awards (
  phone      text        not null,
  kind       text        not null check (kind in ('post', 'comment', 'post_share')),
  item_id    uuid        not null,
  awarded    integer     not null default 0,
  created_at timestamptz not null default now(),
  primary key (phone, kind, item_id)
);
create index if not exists khawater_awards_day_idx on public.khawater_awards (phone, created_at);
alter table public.khawater_awards enable row level security;
drop policy if exists "khawater_awards: admin all" on public.khawater_awards;
create policy "khawater_awards: admin all" on public.khawater_awards
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

create or replace function public._khawater_award(p_phone text, p_kind text, p_post uuid)
returns integer
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_pts   integer := greatest(0, public._setting_int(
                       case p_kind when 'post' then 'points_per_post'
                                   when 'comment' then 'points_per_comment'
                                   else 'points_per_post_share' end,
                       case p_kind when 'post' then 5 else 3 end));
  v_today integer;
begin
  if not public._points_on(p_kind) or v_pts = 0 then
    return 0;
  end if;
  if not exists (select 1 from public.members m where m.phone = p_phone and m.pin_hash is not null) then
    return 0;
  end if;
  select coalesce(sum(a.awarded), 0) into v_today
    from public.khawater_awards a
   where a.phone = p_phone and a.created_at >= public._cairo_day_start();
  v_pts := least(v_pts, greatest(0, public._setting_int('khawater_daily_points_cap', 30) - v_today));
  insert into public.khawater_awards (phone, kind, item_id, awarded)
  values (p_phone, p_kind, p_post, v_pts)
  on conflict do nothing;
  if not found then
    return 0;
  end if;
  if v_pts > 0 then
    perform set_config('fw.points_reason', p_kind, true);
    update public.members set points = points + v_pts where phone = p_phone;
    perform set_config('fw.points_reason', '', true);
  end if;
  return v_pts;
end;
$$;

-- A new post that others can see.
create or replace function public._post_award()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  if new.visibility <> 'private' and new.hidden_at is null then
    perform public._khawater_award(new.author, 'post', new.id);
  end if;
  return null;
end;
$$;
drop trigger if exists posts_award on public.posts;
create trigger posts_award after insert on public.posts
  for each row execute function public._post_award();

-- A comment on someone else's post (once per post).
create or replace function public._comment_award()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  if exists (select 1 from public.posts p where p.id = new.post_id and p.author <> new.author) then
    perform public._khawater_award(new.author, 'comment', new.post_id);
  end if;
  return null;
end;
$$;
drop trigger if exists post_comments_award on public.post_comments;
create trigger post_comments_award after insert on public.post_comments
  for each row execute function public._comment_award();

-- Sharing a public post (the app calls this after the share sheet).
create or replace function public.post_share_award(p_phone text, p_post uuid)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_pts integer;
begin
  perform public._require_me(p_phone);
  if p_phone is null then
    raise exception 'انتهت الجلسة، سجّل الدخول مرة أخرى' using errcode = '28000';
  end if;
  if not exists (select 1 from public.posts p
                  where p.id = p_post and p.visibility = 'public' and p.hidden_at is null) then
    return jsonb_build_object('awarded', 0, 'on', public._points_on('post_share'));
  end if;
  v_pts := public._khawater_award(p_phone, 'post_share', p_post);
  return jsonb_build_object('awarded', v_pts, 'on', public._points_on('post_share'));
end;
$$;

-- What a post or a comment on it paid me (the app asks right after posting or commenting).
create or replace function public.my_khawater_award(p_phone text, p_kind text, p_post uuid)
returns jsonb
language plpgsql
stable security definer
set search_path to 'public'
as $$
begin
  perform public._require_me(p_phone);
  -- fresh: paid by the call that just happened (not by an earlier comment on the same post).
  return (select jsonb_build_object(
            'awarded', coalesce(a.awarded, 0),
            'fresh', coalesce(a.created_at > now() - interval '1 minute', false),
            'on', public._points_on(p_kind))
            from (select 1) one
            left join public.khawater_awards a
              on a.phone = p_phone and a.kind = p_kind and a.item_id = p_post);
end;
$$;

revoke all on function public._points_sources() from public, anon, authenticated;
revoke all on function public._points_on(text) from public, anon, authenticated;
revoke all on function public._points_gate() from public, anon, authenticated;
revoke all on function public._khawater_award(text, text, uuid) from public, anon, authenticated;
revoke all on function public._post_award() from public, anon, authenticated;
revoke all on function public._comment_award() from public, anon, authenticated;
grant execute on function public.points_sources() to anon, authenticated;
grant execute on function public.post_share_award(text, uuid) to anon, authenticated;
grant execute on function public.my_khawater_award(text, text, uuid) to anon, authenticated;

insert into public.settings (key, value) values
  ('points_per_post', to_jsonb(5)),
  ('points_per_comment', to_jsonb(3)),
  ('points_per_post_share', to_jsonb(3)),
  ('khawater_daily_points_cap', to_jsonb(30))
on conflict (key) do nothing;

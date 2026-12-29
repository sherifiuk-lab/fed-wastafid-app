-- «التفاعلات» also lists who shared a «خاطرة», how many times, and with which app.
--   post_shares            + times, last_at, apps ({"whatsapp": 2, "unknown": 1})
--   post_share_award_v2()  like post_share_award(), plus the app the member picked. Only the Android
--                          app can tell; a browser never does ('unknown'). No app tells which group.
--   post_share_award()     same arguments, for old app versions; also counts the times
--   post_people(…, 'shares')  the sharers, latest first. 'apps' only for the sharer, the post's
--                          writer and the admin. 'reactions' and 'reads' answer as before.
-- Shares made before this count as one time each, app unknown. Re-runnable.

alter table public.post_shares add column if not exists times integer not null default 1;
alter table public.post_shares add column if not exists last_at timestamptz;
alter table public.post_shares add column if not exists apps jsonb not null default '{"unknown": 1}'::jsonb;
update public.post_shares set last_at = created_at where last_at is null;
alter table public.post_shares alter column last_at set default now();
alter table public.post_shares alter column last_at set not null;

create or replace function public.post_share_award_v2(p_phone text, p_post uuid, p_app text)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_pts integer;
  v_app text := case when p_app in ('whatsapp', 'facebook', 'messenger', 'instagram', 'telegram', 'other')
                     then p_app else 'unknown' end;
begin
  perform public._require_me(p_phone);
  if p_phone is null then
    raise exception 'انتهت الجلسة، سجّل الدخول مرة أخرى' using errcode = '28000';
  end if;
  if not exists (select 1 from public.posts p
                  where p.id = p_post and p.visibility = 'public' and p.hidden_at is null) then
    return jsonb_build_object('awarded', 0, 'on', public._points_on('post_share'));
  end if;
  insert into public.post_shares as s (post_id, phone, apps)
  values (p_post, p_phone, jsonb_build_object(v_app, 1))
  on conflict (post_id, phone) do update
     set times = s.times + 1, last_at = now(),
         apps = s.apps || jsonb_build_object(v_app, coalesce((s.apps ->> v_app)::integer, 0) + 1)
   -- A double tap or a script does not run the number up.
   where s.last_at < now() - interval '10 seconds';
  v_pts := public._khawater_award(p_phone, 'post_share', p_post);
  return jsonb_build_object('awarded', v_pts, 'on', public._points_on('post_share'),
                            'shares', (select count(*) from public.post_shares s where s.post_id = p_post));
end;
$$;

create or replace function public.post_share_award(p_phone text, p_post uuid)
returns jsonb
language sql
security definer
set search_path to 'public'
as $$
  select public.post_share_award_v2(p_phone, p_post, 'unknown');
$$;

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
  if p_kind = 'shares' then
    return coalesce((
      select jsonb_agg(public._member_card(p_phone, r.phone)
                       || jsonb_build_object('me', r.phone = p_phone, 'times', r.times, 'last_at', r.last_at,
                            'apps', case when r.phone = p_phone or v_p.author = p_phone or public.is_admin()
                                         then r.apps end)
                       order by r.last_at desc)
        from (select * from public.post_shares x where x.post_id = p_post order by x.last_at desc limit 300) r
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

revoke all on function public.post_share_award_v2(text, uuid, text) from public;
grant execute on function public.post_share_award_v2(text, uuid, text) to anon, authenticated;
notify pgrst, 'reload schema';

-- «أقصى عدد خواطر بنقاط في اليوم» (22 Dec 2026): settings.khawater_daily_posts_cap limits how many
-- «خواطر» pay a member in one Cairo day. Posts past it are published as usual, with no points.
-- 0 (the default) = no limit on the number; khawater_daily_points_cap still applies on top.
-- my_khawater_award() also says «capped», so the app can tell the member why nothing was added.
-- Same names and arguments; re-runnable; points already paid are not touched.
-- Undo: run _khawater_award and my_khawater_award from 20270209000000_points_sources.sql again.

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
  v_max   integer := public._setting_int('khawater_daily_posts_cap', 0);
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
  -- The admin's limit on how many posts pay in a day; a post past it is still published.
  if p_kind = 'post' and v_max > 0 and (
       select count(*) from public.khawater_awards a
        where a.phone = p_phone and a.kind = 'post' and a.awarded > 0
          and a.created_at >= public._cairo_day_start()) >= v_max then
    v_pts := 0;
  end if;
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
            -- Recorded but unpaid: a daily limit (posts or points) was already reached.
            'capped', coalesce(a.awarded = 0, false),
            'on', public._points_on(p_kind))
            from (select 1) one
            left join public.khawater_awards a
              on a.phone = p_phone and a.kind = p_kind and a.item_id = p_post);
end;
$$;

revoke all on function public._khawater_award(text, text, uuid) from public, anon, authenticated;
grant execute on function public.my_khawater_award(text, text, uuid) to anon, authenticated;

insert into public.settings (key, value) values ('khawater_daily_posts_cap', to_jsonb(0))
on conflict (key) do nothing;

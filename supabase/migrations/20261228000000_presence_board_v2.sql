-- =====================================================================
-- Migration 29: a richer «الأكثر التزامًا» board.
--   * First and second name (not just the first), the governorate and the photo for each row.
--   * The member's current run of days (streak) so the board can show 🔥.
--   * No more ten people all "1.": ties are broken by the longer current run, then by who
--     reached that count first, so every row gets its own place (1, 2, 3 …).
--   * The top 10 are listed.
-- Re-runnable; nothing is renamed or removed (HANDOFF §0 rule 6).
-- =====================================================================

create or replace function public.presence_leaderboard(p_phone text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_gov   text;
  v_today date := public._cairo_today();
  v_since date := date_trunc('month', public._cairo_today()::timestamp)::date;
begin
  perform public._require_me(p_phone);
  select m.governorate into v_gov from public.members m where m.phone = p_phone;
  if coalesce(v_gov, '') = '' then
    return jsonb_build_object('governorate', '', 'top', '[]'::jsonb, 'me', null);
  end if;
  return (
    with scores as (
      select r.phone,
             count(*)::int  as days,
             max(r.day)     as last_day
        from public.presence_days r
        join public.members m on m.phone = r.phone
       where r.day >= v_since and r.counted and m.governorate = v_gov
         and (m.banned_until is null or m.banned_until < now())
       group by r.phone
    ), streaks as (
      select s.*, coalesce(p.streak, 0) as run, p.last_ping_at as reached_at
        from scores s
        left join public.presence_days p on p.phone = s.phone and p.day = s.last_day
    ), ranked as (
      select s.*,
             -- a run only counts while it is alive: counted today or yesterday
             case when s.last_day >= v_today - 1 then s.run else 0 end as live_run,
             row_number() over (
               order by s.days desc,
                        case when s.last_day >= v_today - 1 then s.run else 0 end desc,
                        s.last_day asc,
                        s.reached_at asc nulls last,
                        s.phone) as pos
        from streaks s
    )
    select jsonb_build_object(
      'governorate', v_gov,
      'top', coalesce((
        select jsonb_agg(jsonb_build_object(
                 'rank', r.pos,
                 'days', r.days,
                 'streak', r.live_run,
                 'name', trim(concat_ws(' ',
                           split_part(regexp_replace(trim(m.name), '\s+', ' ', 'g'), ' ', 1),
                           nullif(split_part(regexp_replace(trim(m.name), '\s+', ' ', 'g'), ' ', 2), ''))),
                 'governorate', coalesce(m.governorate, ''),
                 'avatar', coalesce(m.avatar, ''),
                 'me', r.phone = p_phone) order by r.pos)
          from ranked r join public.members m on m.phone = r.phone
         where r.pos <= 10), '[]'::jsonb),
      'me', (select jsonb_build_object('rank', r.pos, 'days', r.days, 'streak', r.live_run)
               from ranked r where r.phone = p_phone)));
end;
$$;

revoke execute on function public.presence_leaderboard(text) from public, anon, authenticated;
grant execute on function public.presence_leaderboard(text) to anon, authenticated;

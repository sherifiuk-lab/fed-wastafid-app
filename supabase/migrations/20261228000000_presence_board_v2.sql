-- =====================================================================
-- Migration 29: «الأكتر التزامًا» v2.
--   presence_leaderboard_v2(p_phone, p_scope): 'governorate' (default) or 'country'.
--   Each row: first and second name, governorate, photo. Ties on days are broken by the minutes
--   used this month, so ranks are 1, 2, 3… instead of ten people all «1».
--   presence_leaderboard() stays as it was for older apps (HANDOFF §0 rule 6). Re-runnable.
-- =====================================================================

create or replace function public.presence_leaderboard_v2(p_phone text, p_scope text default 'governorate')
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_gov     text;
  v_country boolean := coalesce(p_scope, '') = 'country';
  v_since   date := date_trunc('month', public._cairo_today()::timestamp)::date;
begin
  perform public._require_me(p_phone);
  select m.governorate into v_gov from public.members m where m.phone = p_phone;
  if not v_country and coalesce(v_gov, '') = '' then
    return jsonb_build_object('scope', 'governorate', 'governorate', '', 'top', '[]'::jsonb, 'me', null);
  end if;
  return (
    with scores as (
      select r.phone,
             count(*) filter (where r.counted)::int as days,
             sum(r.seconds)::bigint as seconds
        from public.presence_days r
        join public.members m on m.phone = r.phone
       where r.day >= v_since
         and m.pin_hash is not null
         and (m.banned_until is null or m.banned_until < now())
         and (v_country or m.governorate = v_gov)
       group by r.phone
      having count(*) filter (where r.counted) > 0
    ), ranked as (
      select s.*, row_number() over (order by s.days desc, s.seconds desc, s.phone) as pos
        from scores s
    )
    select jsonb_build_object(
      'scope', case when v_country then 'country' else 'governorate' end,
      'governorate', case when v_country then '' else v_gov end,
      'top', coalesce((
        select jsonb_agg(jsonb_build_object(
                 'rank', r.pos, 'days', r.days,
                 'name', array_to_string((regexp_split_to_array(trim(m.name), '\s+'))[1:2], ' '),
                 'governorate', coalesce(m.governorate, ''),
                 'avatar', coalesce(m.avatar, ''),
                 'me', r.phone = p_phone) order by r.pos)
          from ranked r join public.members m on m.phone = r.phone
         where r.pos <= 10), '[]'::jsonb),
      'me', (select jsonb_build_object('rank', r.pos, 'days', r.days) from ranked r where r.phone = p_phone)));
end;
$$;

revoke execute on function public.presence_leaderboard_v2(text, text) from public, anon, authenticated;
grant execute on function public.presence_leaderboard_v2(text, text) to anon, authenticated;

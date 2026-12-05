-- =====================================================================
-- Migration 21: one daily points cap for everything a member earns by sharing.
--   Adding or sending contacts is never blocked, but its points stop at the daily cap
--   (setting daily_points_cap, counted with link opens, sign-ups and shares, Cairo day).
--   contact_awards: what each member earned from new numbers, per day (also the base of the
--   leaderboard's «new numbers» score). Legacy RPCs keep their names and arguments; add_members
--   now also returns `capped`. Re-runnable.
-- =====================================================================

create table if not exists public.contact_awards (
  sender_phone text    not null,
  day          date    not null,
  added        integer not null default 0,
  awarded      integer not null default 0,
  primary key (sender_phone, day)
);
alter table public.contact_awards enable row level security;
drop policy if exists "contact_awards: admin all" on public.contact_awards;
create policy "contact_awards: admin all" on public.contact_awards
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- History: every number a member ever sent, per Cairo day, worth at most the cap.
insert into public.contact_awards (sender_phone, day, added, awarded)
select s.phone, s.day, s.added,
       least(s.added * greatest(0, public._setting_int('points_per_contact', 1)),
             public._setting_int('daily_points_cap', 20))
  from (select substring(m.invited_by from '\((01[0-9]{9})\)$') as phone,
               (m.created_at at time zone 'Africa/Cairo')::date as day,
               count(*)::integer as added
          from public.members m
         where m.invited_by ~ '\(01[0-9]{9}\)$'
         group by 1, 2) s
on conflict (sender_phone, day) do nothing;

create or replace function public._points_today(p_phone text)
returns integer
language sql
stable
security definer
set search_path = public
as $$
  select (coalesce((select sum(o.awarded) from public.ad_opens o
                     where o.sharer_phone = p_phone
                       and (o.created_at at time zone 'Africa/Cairo')::date = public._cairo_today()), 0)
        + coalesce((select sum(r.awarded) from public.referral_signups r
                     where r.inviter_phone = p_phone
                       and (r.created_at at time zone 'Africa/Cairo')::date = public._cairo_today()), 0)
        + coalesce((select sum(a.awarded) from public.contact_awards a
                     where a.sender_phone = p_phone and a.day = public._cairo_today()), 0)
        + coalesce((select sum(s.awarded) from public.share_awards s
                     where s.phone = p_phone
                       and (s.created_at at time zone 'Africa/Cairo')::date = public._cairo_today()), 0)
         )::integer;
$$;

create or replace function public.add_members__impl(p_sender_phone text, p_contacts jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_sender public.members;
  v_item   jsonb;
  v_phone  text;
  v_name   text;
  v_rows   integer;
  v_added  integer := 0;
  v_known  text[]  := '{}';
  v_per    integer := greatest(0, public._setting_int('points_per_contact', 1));
  v_cap    integer := public._setting_int('daily_points_cap', 20);
  v_worth  integer;
  v_award  integer;
  v_points integer;
begin
  select * into v_sender from public.members m where m.phone = p_sender_phone for update;
  if not found then
    raise exception 'المرسل غير مسجل';
  end if;
  if jsonb_typeof(p_contacts) <> 'array' or jsonb_array_length(p_contacts) > 500 then
    raise exception 'قائمة الأسماء غير صالحة أو أكبر من 500';
  end if;

  for v_item in select * from jsonb_array_elements(p_contacts) loop
    v_phone := v_item ->> 'phone';
    v_name  := left(coalesce(nullif(trim(v_item ->> 'name'), ''), 'عضو'), 80);
    continue when v_phone is null
               or v_phone !~ '^01[0125][0-9]{8}$'
               or v_phone = p_sender_phone;

    insert into public.contacts (owner_phone, phone, name)
    values (p_sender_phone, v_phone, v_name)
    on conflict do nothing;

    insert into public.members (name, phone, invited_by)
    values (v_name, v_phone, left(v_sender.name || ' (' || v_sender.phone || ')', 120))
    on conflict (phone) do nothing;
    get diagnostics v_rows = row_count;

    if v_rows > 0 then
      v_added := v_added + 1;
    else
      v_known := v_known || v_phone;
    end if;
  end loop;

  -- Every number is added, but the points stop at what is left of today's cap.
  v_worth := v_added * v_per;
  v_award := least(v_worth, greatest(0, v_cap - public._points_today(p_sender_phone)));

  update public.members
     set points = points + v_award
   where phone = p_sender_phone
  returning points into v_points;

  if v_added > 0 then
    insert into public.contact_awards (sender_phone, day, added, awarded)
    values (p_sender_phone, public._cairo_today(), v_added, v_award)
    on conflict (sender_phone, day) do update
      set added = public.contact_awards.added + excluded.added,
          awarded = public.contact_awards.awarded + excluded.awarded;
    insert into public.admin_notifications (title, body)
    values ('قائمة أعضاء جديدة (+' || v_added || ')',
            'المرسل: ' || v_sender.name || ' (' || v_sender.phone || ') أضاف ' || v_added || ' عضو جديد.');
  end if;

  return jsonb_build_object('added', v_added, 'earned', v_award,
                            'points', v_points, 'known', to_jsonb(v_known),
                            'capped', v_award < v_worth);
end;
$$;

create or replace function public.share_item(p_phone text, p_kind text, p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_points integer := greatest(0, public._setting_int('points_per_share', 1));
  v_today  integer;
begin
  perform public._require_me(p_phone);
  if p_kind = 'coupon' then
    if not exists (select 1 from public.coupons c where c.id = p_id and c.status = 'published') then
      raise exception 'الكوبون ده مش متاح';
    end if;
  elsif p_kind = 'reward' then
    if not exists (select 1 from public.rewards r where r.id = p_id) then
      raise exception 'الجايزة دي مش موجودة';
    end if;
  else
    raise exception 'نوع غير معروف';
  end if;
  if exists (select 1 from public.share_awards a
              where a.phone = p_phone and a.kind = p_kind and a.item_id = p_id) then
    return jsonb_build_object('awarded', 0, 'already', true);
  end if;
  select count(*) into v_today from public.share_awards a
   where a.phone = p_phone and a.awarded > 0
     and (a.created_at at time zone 'Africa/Cairo')::date = public._cairo_today();
  if v_today >= 10 then
    v_points := 0;
  end if;
  -- The daily cap is shared with link opens, sign-ups and new numbers.
  v_points := least(v_points,
                    greatest(0, public._setting_int('daily_points_cap', 20) - public._points_today(p_phone)));
  insert into public.share_awards (phone, kind, item_id, awarded)
  values (p_phone, p_kind, p_id, v_points)
  on conflict do nothing;
  if v_points > 0 then
    update public.members set points = points + v_points where phone = p_phone;
  end if;
  return jsonb_build_object('awarded', v_points, 'already', false);
end;
$$;

create or replace function public.leaderboard(p_governorate text default '')
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  with since as (
    select (date_trunc('month', now() at time zone 'Africa/Cairo') at time zone 'Africa/Cairo') as t
  ), earned as (
    select o.sharer_phone as phone, sum(o.awarded) as pts
      from public.ad_opens o, since where o.created_at >= since.t group by 1
    union all
    select r.inviter_phone, sum(r.awarded)
      from public.referral_signups r, since where r.created_at >= since.t group by 1
    union all
    select a.sender_phone, sum(a.awarded)
      from public.contact_awards a, since
     where a.day >= (since.t at time zone 'Africa/Cairo')::date group by 1
  ), scores as (
    select e.phone, sum(e.pts)::integer as score
      from earned e
      join public.members m on m.phone = e.phone
     where m.pin_hash is not null
       and (m.banned_until is null or m.banned_until < now())
       and (coalesce(p_governorate, '') = '' or m.governorate = p_governorate)
     group by e.phone
    having sum(e.pts) > 0
  ), ranked as (
    select s.*, rank() over (order by s.score desc) as pos from scores s
  )
  select jsonb_build_object(
    'month_start', (select t from since),
    'prize', coalesce((select s.value #>> '{}' from public.settings s where s.key = 'leaderboard_prize'), ''),
    'top', coalesce((
      select jsonb_agg(jsonb_build_object(
               'rank', r.pos, 'score', r.score,
               'name', split_part(trim(m.name), ' ', 1), 'governorate', m.governorate,
               'avatar', m.avatar, 'me', r.phone = public._session_phone())
             order by r.pos, m.name)
        from ranked r join public.members m on m.phone = r.phone
       where r.pos <= 20), '[]'::jsonb),
    'me', (select jsonb_build_object('rank', r.pos, 'score', r.score)
             from ranked r where r.phone = public._session_phone()));
$$;

-- =====================================================================
-- Migration 38: the admin runs «سؤال النهارده».
--   daily_questions.show_on: a question for one day (Ramadan, Eid…); after that day it joins
--   the turn. updated_at decides between two questions set for the same day.
--   _question_for(day): that day's question (a dated one first, else the next in turn).
--   daily_question(): same arguments, uses _question_for().
--   admin_daily_questions(), admin_save_question(), admin_delete_question(), admin_skip_question().
--   Answers stay when a question changes; a deleted question only drops the label on its answers.
-- Re-runnable; nothing is renamed or removed (HANDOFF §0 rule 6).
-- =====================================================================

alter table public.daily_questions add column if not exists show_on date;
alter table public.daily_questions add column if not exists updated_at timestamptz not null default now();
alter table public.daily_questions drop constraint if exists daily_questions_body_len;
alter table public.daily_questions add constraint daily_questions_body_len
  check (char_length(btrim(body)) between 3 and 150);

create or replace function public._question_for(p_day date)
returns uuid
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_id uuid;
  v_n  integer;
begin
  select q.id into v_id from public.daily_questions q
   where q.active and q.show_on = p_day
   order by q.updated_at desc limit 1;
  if v_id is not null then
    return v_id;
  end if;
  select count(*) into v_n from public.daily_questions q
   where q.active and (q.show_on is null or q.show_on < p_day);
  if v_n = 0 then
    return null;
  end if;
  select q.id into v_id from public.daily_questions q
   where q.active and (q.show_on is null or q.show_on < p_day)
   order by q.sort, q.created_at, q.id
  offset ((p_day - date '2026-01-01') % v_n) limit 1;
  return v_id;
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
begin
  perform public._require_me(p_phone);
  select * into v_q from public.daily_questions q
   where q.id = public._question_for(public._cairo_today());
  if not found then
    return null;
  end if;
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


create or replace function public.admin_daily_questions()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_today date := public._cairo_today();
  v_next  jsonb := '{}'::jsonb;
  v_id    uuid;
  d       integer;
begin
  if not public.is_admin() then
    raise exception 'لا تملك صلاحية تنفيذ هذه العملية';
  end if;
  -- When each question shows next (the next 60 days).
  for d in 0..60 loop
    v_id := public._question_for(v_today + d);
    if v_id is not null and not v_next ? v_id::text then
      v_next := v_next || jsonb_build_object(v_id::text, d);
    end if;
  end loop;
  v_id := public._question_for(v_today);
  return jsonb_build_object(
    'today', (select jsonb_build_object(
                'id', q.id, 'body', q.body,
                'answers', (select count(*) from public.posts p
                             where p.question_id = q.id and p.created_at >= public._cairo_day_start()))
                from public.daily_questions q where q.id = v_id),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', q.id, 'body', q.body, 'active', q.active, 'show_on', q.show_on,
               'in_days', (v_next ->> q.id::text)::int,
               'answers', (select count(*) from public.posts p where p.question_id = q.id))
             order by (v_next ->> q.id::text)::int nulls last, q.sort, q.created_at)
        from public.daily_questions q), '[]'::jsonb));
end;
$$;

create or replace function public.admin_save_question(
  p_id uuid, p_body text, p_active boolean default true, p_show_on date default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_body text := btrim(coalesce(p_body, ''));
begin
  if not public.is_admin() then
    raise exception 'لا تملك صلاحية تنفيذ هذه العملية';
  end if;
  if char_length(v_body) < 3 or char_length(v_body) > 150 then
    raise exception 'السؤال لازم يكون من ٣ لـ ١٥٠ حرف';
  end if;
  if exists (select 1 from public.daily_questions q where q.body = v_body and q.id is distinct from p_id) then
    raise exception 'السؤال ده موجود قبل كده';
  end if;
  if p_id is null then
    insert into public.daily_questions (body, sort, active, show_on)
    values (v_body, coalesce((select max(sort) from public.daily_questions), 0) + 1,
            coalesce(p_active, true), p_show_on);
  else
    update public.daily_questions
       set body = v_body, active = coalesce(p_active, true), show_on = p_show_on, updated_at = now()
     where id = p_id;
    if not found then
      raise exception 'السؤال ده مش موجود';
    end if;
  end if;
  return public.admin_daily_questions();
end;
$$;

create or replace function public.admin_delete_question(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'لا تملك صلاحية تنفيذ هذه العملية';
  end if;
  delete from public.daily_questions where id = p_id;
  return public.admin_daily_questions();
end;
$$;

-- «اللي بعده»: today shows the question that would have come tomorrow.
create or replace function public.admin_skip_question()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_today date := public._cairo_today();
  v_now   uuid := public._question_for(v_today);
  v_next  uuid;
  d       integer;
begin
  if not public.is_admin() then
    raise exception 'لا تملك صلاحية تنفيذ هذه العملية';
  end if;
  for d in 1..60 loop
    v_next := public._question_for(v_today + d);
    exit when v_next is not null and v_next is distinct from v_now;
  end loop;
  if v_next is null or v_next = v_now then
    raise exception 'مفيش سؤال تاني شغال';
  end if;
  update public.daily_questions set show_on = v_today, updated_at = now() where id = v_next;
  return public.admin_daily_questions();
end;
$$;

revoke execute on function public._question_for(date) from public, anon, authenticated;
do $$
declare
  f text;
begin
  foreach f in array array['admin_daily_questions()', 'admin_save_question(uuid, text, boolean, date)',
                           'admin_delete_question(uuid)', 'admin_skip_question()'] loop
    execute format('revoke execute on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

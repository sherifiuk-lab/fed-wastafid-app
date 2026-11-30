-- =====================================================================
-- فيد واستفيد — تحديث 8: المسجلين (صورة/محافظة/حظر/حذف) + نظام السحب على الجوايز
-- شغّله بعد تحديث 7. آمن لو اتشغّل أكتر من مرة.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1) بيانات المسجلين
-- ---------------------------------------------------------------------
alter table public.members add column if not exists governorate   text not null default '';
alter table public.members add column if not exists registered_at timestamptz;
alter table public.members add column if not exists banned_until  timestamptz;
alter table public.members add column if not exists ban_reason    text not null default '';
alter table public.members add column if not exists avatar        text not null default '';
do $$ begin
  alter table public.members add constraint members_governorate_len check (char_length(governorate) <= 40);
exception when duplicate_object then null; end $$;

update public.members set registered_at = created_at where pin_hash is not null and registered_at is null;
create index if not exists members_registered_idx on public.members (registered_at desc) where pin_hash is not null;

-- وقت التسجيل الفعلي = أول مرة يتحط للرقم كود سري
create or replace function public._members_registered_at()
returns trigger
language plpgsql
as $$
begin
  if new.pin_hash is not null and new.registered_at is null then
    new.registered_at := now();
  end if;
  return new;
end;
$$;
drop trigger if exists members_registered_at on public.members;
create trigger members_registered_at before insert or update of pin_hash on public.members
  for each row execute function public._members_registered_at();

-- الحساب الموقوف مايقدرش يستخدم أي خدمة
create or replace function public._require_me(p_phone text)
returns void
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_until timestamptz;
begin
  if p_phone is null then return; end if;
  if public._session_phone() is distinct from p_phone then
    raise exception 'انتهت الجلسة، سجّل الدخول مرة أخرى' using errcode = '28000';
  end if;
  select banned_until into v_until from public.members where phone = p_phone;
  if v_until is not null and v_until > now() then
    raise exception 'حسابك موقوف مؤقتاً لحد %', to_char(v_until at time zone 'Africa/Cairo', 'YYYY-MM-DD HH24:MI');
  end if;
end;
$$;
grant execute on function public._require_me(text) to anon, authenticated;

create or replace function public._account_payload(p_phone text, p_token text)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object('token', p_token, 'name', m.name, 'phone', m.phone, 'points', m.points,
                            'invited_by', m.invited_by, 'avatar', m.avatar, 'governorate', m.governorate,
                            'registered_at', m.registered_at)
  from public.members m where m.phone = p_phone;
$$;
revoke all on function public._account_payload(text, text) from public, anon, authenticated;

-- الدخول: نفس القديم + منع الحساب الموقوف
create or replace function public.login_account(p_phone text, p_pin text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_m public.members;
begin
  select * into v_m from public.members where phone = p_phone;
  if not found or v_m.pin_hash is null then
    raise exception 'هذا الرقم غير مسجل، أنشئ حساباً جديداً';
  end if;
  if v_m.banned_until is not null and v_m.banned_until > now() then
    return jsonb_build_object('error', 'حسابك موقوف مؤقتاً لحد ' ||
      to_char(v_m.banned_until at time zone 'Africa/Cairo', 'YYYY-MM-DD HH24:MI') ||
      coalesce(' — ' || nullif(v_m.ban_reason, ''), ''));
  end if;
  if v_m.locked_until is not null and v_m.locked_until > now() then
    return jsonb_build_object('error', 'محاولات كثيرة خاطئة، حاول بعد ' ||
      ceil(extract(epoch from (v_m.locked_until - now())) / 60) || ' دقيقة');
  end if;
  if extensions.crypt(coalesce(p_pin, ''), v_m.pin_hash) <> v_m.pin_hash then
    update public.members
      set failed_logins = case when failed_logins + 1 >= 5 then 0 else failed_logins + 1 end,
          locked_until = case when failed_logins + 1 >= 5 then now() + interval '15 minutes' else null end
      where phone = p_phone;
    return jsonb_build_object('error', case when v_m.failed_logins + 1 >= 5
      then 'محاولات كثيرة خاطئة، تم قفل الدخول 15 دقيقة'
      else 'الكود السري غير صحيح (متبقي ' || (4 - v_m.failed_logins) || ' محاولات)' end);
  end if;
  update public.members set failed_logins = 0, locked_until = null where phone = p_phone;
  return public._account_payload(p_phone, public._new_session(p_phone));
end;
$$;
revoke all on function public.login_account(text, text) from public;
grant execute on function public.login_account(text, text) to anon, authenticated;

-- تعديل بياناتي (الاسم والمحافظة)
create or replace function public.update_my_profile(p_phone text, p_name text, p_governorate text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public._require_me(p_phone);
  if coalesce(trim(p_name), '') = '' then
    raise exception 'اكتب اسمك';
  end if;
  update public.members
     set name = left(trim(p_name), 80),
         governorate = left(trim(coalesce(p_governorate, '')), 40)
   where phone = p_phone;
  return jsonb_build_object('ok', true);
end;
$$;
revoke all on function public.update_my_profile(text, text, text) from public;
grant execute on function public.update_my_profile(text, text, text) to anon, authenticated;

-- صورة البروفايل (صورة مصغرة فقط)
create or replace function public.set_my_avatar(p_phone text, p_avatar text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public._require_me(p_phone);
  if coalesce(p_avatar, '') <> '' and (p_avatar !~ '^data:image/(jpeg|png|webp);base64,' or char_length(p_avatar) > 60000) then
    raise exception 'الصورة كبيرة أو صيغتها غير مدعومة';
  end if;
  update public.members set avatar = coalesce(p_avatar, '') where phone = p_phone;
  return jsonb_build_object('ok', true);
end;
$$;
revoke all on function public.set_my_avatar(text, text) from public;
grant execute on function public.set_my_avatar(text, text) to anon, authenticated;

-- شجرتي: الأرقام اللي بعتها العضو أو اللي سجّلوا من رابطه
create or replace function public.my_tree(p_phone text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public._require_me(p_phone);
  return coalesce((
    select jsonb_agg(jsonb_build_object('name', m.name, 'phone', m.phone,
                                        'registered', m.pin_hash is not null,
                                        'at', coalesce(m.registered_at, m.created_at))
                     order by (m.pin_hash is not null) desc, coalesce(m.registered_at, m.created_at) desc)
      from (select * from public.members
             where phone <> p_phone
               and (invited_by like '%(' || p_phone || ')'
                    or phone in (select new_phone from public.referral_signups where inviter_phone = p_phone))
             limit 1000) m), '[]'::jsonb);
end;
$$;
revoke all on function public.my_tree(text) from public;
grant execute on function public.my_tree(text) to anon, authenticated;

-- ---------------------------------------------------------------------
-- 2) الإدارة: قائمة المسجلين + إجراءات (إيقاف/حذف/...)
-- ---------------------------------------------------------------------
create or replace function public.admin_registered(p_search text default '', p_gov text default '',
                                                   p_offset integer default 0, p_limit integer default 50)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_q text := nullif(trim(coalesce(p_search, '')), '');
  v_g text := nullif(trim(coalesce(p_gov, '')), '');
begin
  if not public.is_admin() then
    raise exception 'لا تملك صلاحية تنفيذ هذه العملية';
  end if;
  return jsonb_build_object(
    'total', (select count(*) from public.members m where m.pin_hash is not null
               and (v_q is null or m.name ilike '%' || v_q || '%' or m.phone like '%' || v_q || '%')
               and (v_g is null or m.governorate = v_g)),
    'banned', (select count(*) from public.members where pin_hash is not null and banned_until > now()),
    'rows', coalesce((select jsonb_agg(s.j order by s.reg desc nulls last) from (
        select m.registered_at as reg,
               jsonb_build_object('name', m.name, 'phone', m.phone, 'avatar', m.avatar, 'governorate', m.governorate,
                 'registered_at', m.registered_at, 'points', m.points, 'invited_by', m.invited_by,
                 'banned_until', case when m.banned_until > now() then m.banned_until end, 'ban_reason', m.ban_reason) as j
          from public.members m
         where m.pin_hash is not null
           and (v_q is null or m.name ilike '%' || v_q || '%' or m.phone like '%' || v_q || '%')
           and (v_g is null or m.governorate = v_g)
         order by m.registered_at desc nulls last
         offset greatest(0, p_offset) limit least(greatest(1, p_limit), 200)) s), '[]'::jsonb)
  );
end;
$$;
revoke all on function public.admin_registered(text, text, integer, integer) from public;
grant execute on function public.admin_registered(text, text, integer, integer) to authenticated;

create or replace function public.admin_member_action(p_phone text, p_action text, p_days integer default 0, p_reason text default '')
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_m public.members;
begin
  if not public.is_admin() then
    raise exception 'لا تملك صلاحية تنفيذ هذه العملية';
  end if;
  select * into v_m from public.members where phone = p_phone;
  if not found then
    raise exception 'العضو غير موجود';
  end if;

  if p_action = 'ban' then
    if coalesce(p_days, 0) < 1 or p_days > 3650 then raise exception 'مدة الإيقاف غير صحيحة'; end if;
    update public.members set banned_until = now() + make_interval(days => p_days),
                              ban_reason = left(trim(coalesce(p_reason, '')), 120)
     where phone = p_phone;
    delete from public.member_sessions where phone = p_phone;
  elsif p_action = 'unban' then
    update public.members set banned_until = null, ban_reason = '' where phone = p_phone;
  elsif p_action = 'logout' then
    delete from public.member_sessions where phone = p_phone;
  elsif p_action = 'reset_pin' then
    update public.members set pin_hash = null, failed_logins = 0, locked_until = null where phone = p_phone;
    delete from public.member_sessions where phone = p_phone;
  elsif p_action = 'delete' then
    delete from public.member_sessions  where phone = p_phone;
    delete from public.contacts         where owner_phone = p_phone;
    delete from public.ad_opens         where sharer_phone = p_phone;
    delete from public.referral_signups where new_phone = p_phone or inviter_phone = p_phone;
    delete from public.draw_entries     where phone = p_phone
      and round_id in (select id from public.draw_rounds where status in ('open', 'counting'));
    delete from public.claims           where member_phone = p_phone;
    delete from public.members          where phone = p_phone;
  else
    raise exception 'إجراء غير معروف';
  end if;
  return jsonb_build_object('ok', true);
end;
$$;

-- ---------------------------------------------------------------------
-- 3) نظام السحب على الجوايز
-- ---------------------------------------------------------------------
alter table public.rewards add column if not exists min_participants integer not null default 10;
alter table public.rewards add column if not exists winners_count    integer not null default 1;
alter table public.rewards add column if not exists sponsor_name     text    not null default '';
alter table public.rewards add column if not exists deduct_points    boolean not null default true;
do $$ begin
  alter table public.rewards add constraint rewards_draw_limits check (min_participants between 1 and 100000 and winners_count between 1 and 100);
exception when duplicate_object then null; end $$;

-- أكواد/روابط الجايزة السرية: الإدارة بس تشوفها، والفايز ياخد بتاعه
create table if not exists public.reward_secrets (
  reward_id   uuid primary key references public.rewards(id) on delete cascade,
  prize_codes text not null default '',
  prize_link  text not null default ''
);
alter table public.reward_secrets enable row level security;
drop policy if exists "reward_secrets: admin all" on public.reward_secrets;
create policy "reward_secrets: admin all" on public.reward_secrets
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

create table if not exists public.draw_rounds (
  id               uuid primary key default gen_random_uuid(),
  reward_id        uuid not null references public.rewards(id) on delete cascade,
  status           text not null default 'open' check (status in ('open', 'counting', 'drawn', 'cancelled')),
  reward_title     text not null default '',
  points           integer not null default 0,
  deduct_points    boolean not null default true,
  min_participants integer not null default 10,
  winners_count    integer not null default 1,
  sponsor_name     text not null default '',
  draw_at          timestamptz,
  drawn_at         timestamptz,
  created_at       timestamptz not null default now()
);
create index if not exists draw_rounds_reward_idx on public.draw_rounds (reward_id, created_at desc);

create table if not exists public.draw_entries (
  round_id    uuid not null references public.draw_rounds(id) on delete cascade,
  phone       text not null,
  name        text not null default '',
  points_paid integer not null default 0,
  joined_at   timestamptz not null default now(),
  primary key (round_id, phone)
);

create table if not exists public.draw_winners (
  round_id   uuid not null references public.draw_rounds(id) on delete cascade,
  rank       integer not null,
  phone      text not null,
  name       text not null default '',
  prize_code text not null default '',
  prize_link text not null default '',
  claimed_at timestamptz,
  primary key (round_id, rank)
);

alter table public.draw_rounds  enable row level security;
alter table public.draw_entries enable row level security;
alter table public.draw_winners enable row level security;
drop policy if exists "draw_rounds: admin all"  on public.draw_rounds;
drop policy if exists "draw_entries: admin all" on public.draw_entries;
drop policy if exists "draw_winners: admin all" on public.draw_winners;
create policy "draw_rounds: admin all"  on public.draw_rounds  for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "draw_entries: admin all" on public.draw_entries for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy "draw_winners: admin all" on public.draw_winners for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- مدة العد التنازلي بعد اكتمال العدد، ومدة ظهور النتيجة
create or replace function public._draw_countdown() returns interval language sql immutable as $$ select interval '59 minutes' $$;
create or replace function public._draw_results_for() returns interval language sql immutable as $$ select interval '3 days' $$;

-- الجولة الحالية لكل جايزة (تتعمل لوحدها، وجولة جديدة بعد انتهاء عرض النتيجة)
create or replace function public._ensure_round(p_reward_id uuid)
returns public.draw_rounds
language plpgsql
security definer
set search_path = public
as $$
declare
  v_r  public.draw_rounds;
  v_rw public.rewards;
begin
  perform pg_advisory_xact_lock(hashtext('fw-draw-' || p_reward_id::text));
  select * into v_r from public.draw_rounds
   where reward_id = p_reward_id and status <> 'cancelled'
   order by created_at desc limit 1;
  if found and not (v_r.status = 'drawn' and v_r.drawn_at < now() - public._draw_results_for()) then
    return v_r;
  end if;
  select * into v_rw from public.rewards where id = p_reward_id;
  if not found then return null; end if;
  insert into public.draw_rounds (reward_id, reward_title, points, deduct_points, min_participants, winners_count, sponsor_name)
  values (v_rw.id, v_rw.title, v_rw.points, v_rw.deduct_points, v_rw.min_participants, v_rw.winners_count, v_rw.sponsor_name)
  returning * into v_r;
  return v_r;
end;
$$;
revoke all on function public._ensure_round(uuid) from public, anon, authenticated;

-- السحب نفسه: على السيرفر وعشوائي، ومرة واحدة بس لكل جولة
create or replace function public._run_draw(p_round_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_r     public.draw_rounds;
  v_codes text[];
  v_link  text := '';
  v_names text;
begin
  select * into v_r from public.draw_rounds where id = p_round_id for update;
  if not found or v_r.status <> 'counting' or v_r.draw_at > now() then return; end if;

  select coalesce(array_remove(array(select trim(x) from unnest(string_to_array(replace(s.prize_codes, E'\r', ''), E'\n')) x), ''), '{}'),
         coalesce(s.prize_link, '')
    into v_codes, v_link
    from public.reward_secrets s where s.reward_id = v_r.reward_id;
  v_codes := coalesce(v_codes, '{}');

  insert into public.draw_winners (round_id, rank, phone, name, prize_code, prize_link)
  select v_r.id, w.rk, w.phone, w.name,
         coalesce(case when array_length(v_codes, 1) = 1 then v_codes[1] else v_codes[w.rk] end, ''),
         coalesce(v_link, '')
    from (select e.phone, e.name, row_number() over (order by gen_random_uuid()) as rk
            from public.draw_entries e where e.round_id = v_r.id) w
   where w.rk <= v_r.winners_count;

  update public.draw_rounds set status = 'drawn', drawn_at = v_r.draw_at where id = v_r.id;

  select string_agg(name || ' (' || phone || ')', '، ' order by rank) into v_names from public.draw_winners where round_id = v_r.id;
  insert into public.admin_notifications (title, body)
  values ('تم السحب على: ' || v_r.reward_title, 'الفايز: ' || coalesce(v_names, 'مفيش مشتركين'));
end;
$$;
revoke all on function public._run_draw(uuid) from public, anon, authenticated;

create or replace function public._draw_item(p_round public.draw_rounds, p_me text)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'reward_id', rw.id, 'title', rw.title, 'desc', rw.description, 'points', rw.points,
    'sponsor', coalesce(nullif(p_round.sponsor_name, ''), rw.sponsor_name),
    'winners_count', p_round.winners_count, 'min', p_round.min_participants, 'deduct', p_round.deduct_points,
    'round_id', p_round.id, 'status', p_round.status, 'draw_at', p_round.draw_at, 'drawn_at', p_round.drawn_at,
    'results_until', p_round.drawn_at + public._draw_results_for(),
    'joined', (select count(*) from public.draw_entries e where e.round_id = p_round.id),
    'me_joined', p_me is not null and exists (select 1 from public.draw_entries e where e.round_id = p_round.id and e.phone = p_me),
    'wheel', coalesce((
      select jsonb_agg(jsonb_build_object('n', x.n, 'k', x.k) order by x.k)
        from (select array_to_string((regexp_split_to_array(trim(e.name), '\s+'))[1:2], ' ') as n,
                     left(md5(e.phone || p_round.id::text), 8) as k
                from public.draw_entries e
                left join public.draw_winners w on w.round_id = e.round_id and w.phone = e.phone
               where e.round_id = p_round.id
               order by (w.phone is not null) desc, md5(e.phone || p_round.id::text)
               limit 24) x), '[]'::jsonb),
    'winners', coalesce((
      select jsonb_agg(jsonb_build_object('rank', w.rank,
                 'name', array_to_string((regexp_split_to_array(trim(w.name), '\s+'))[1:2], ' '),
                 'phone_hint', left(w.phone, 3) || '•••••' || right(w.phone, 3),
                 'k', left(md5(w.phone || p_round.id::text), 8),
                 'me', p_me is not null and w.phone = p_me) order by w.rank)
        from public.draw_winners w where w.round_id = p_round.id), '[]'::jsonb)
  )
  from public.rewards rw where rw.id = p_round.reward_id;
$$;
revoke all on function public._draw_item(public.draw_rounds, text) from public, anon, authenticated;

-- كل الجوايز وحالة السحب بتاعها (ويعمل السحب لو جه وقته)
create or replace function public.draws_overview()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_me    text := public._session_phone();
  v_rw    record;
  v_r     public.draw_rounds;
  v_items jsonb := '[]'::jsonb;
begin
  for v_rw in select id from public.rewards order by sort_order, created_at loop
    v_r := public._ensure_round(v_rw.id);
    if v_r.status = 'counting' and v_r.draw_at <= now() then
      perform public._run_draw(v_r.id);
      select * into v_r from public.draw_rounds where id = v_r.id;
    end if;
    v_items := v_items || jsonb_build_array(public._draw_item(v_r, v_me));
  end loop;
  return jsonb_build_object('now', now(), 'items', v_items,
    'points', (select points from public.members where phone = v_me));
end;
$$;
revoke all on function public.draws_overview() from public;
grant execute on function public.draws_overview() to anon, authenticated;

-- الانضمام للسحب: لازم النقاط تكفي، ومرة واحدة لكل جولة
create or replace function public.draw_join(p_phone text, p_reward_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_r     public.draw_rounds;
  v_m     public.members;
  v_count integer;
  v_paid  integer := 0;
begin
  perform public._require_me(p_phone);
  v_r := public._ensure_round(p_reward_id);
  if v_r.id is null then raise exception 'الجايزة دي مش موجودة'; end if;
  select * into v_r from public.draw_rounds where id = v_r.id for update;

  if v_r.status not in ('open', 'counting') or (v_r.status = 'counting' and v_r.draw_at <= now()) then
    raise exception 'السحب ده اتقفل، استنى الجولة الجاية';
  end if;
  if exists (select 1 from public.draw_entries where round_id = v_r.id and phone = p_phone) then
    raise exception 'إنت منضم للسحب ده بالفعل';
  end if;

  select * into v_m from public.members where phone = p_phone for update;
  if v_m.points < v_r.points then
    raise exception 'نقاطك مش كفاية: محتاج % نقطة ومعاك %', v_r.points, v_m.points;
  end if;
  if v_r.deduct_points then
    v_paid := v_r.points;
    update public.members set points = points - v_paid where phone = p_phone;
  end if;
  insert into public.draw_entries (round_id, phone, name, points_paid) values (v_r.id, p_phone, v_m.name, v_paid);

  select count(*) into v_count from public.draw_entries where round_id = v_r.id;
  if v_r.status = 'open' and v_count >= v_r.min_participants then
    update public.draw_rounds set status = 'counting', draw_at = now() + public._draw_countdown() where id = v_r.id;
    insert into public.admin_notifications (title, body)
    values ('اكتمل العدد: ' || v_r.reward_title, 'السحب هيبدأ بعد 59 دقيقة (' || v_count || ' مشترك).');
  end if;

  select * into v_r from public.draw_rounds where id = v_r.id;
  return jsonb_build_object('ok', true, 'points', v_m.points - v_paid, 'item', public._draw_item(v_r, p_phone));
end;
$$;
revoke all on function public.draw_join(text, uuid) from public;
grant execute on function public.draw_join(text, uuid) to anon, authenticated;

-- الجايزة: للفايز بس
create or replace function public.my_prize(p_round_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_me text := public._session_phone();
  v_w  public.draw_winners;
  v_r  public.draw_rounds;
begin
  if v_me is null then raise exception 'انتهت الجلسة، سجّل الدخول مرة أخرى' using errcode = '28000'; end if;
  perform public._require_me(v_me);
  select * into v_w from public.draw_winners where round_id = p_round_id and phone = v_me;
  if not found then raise exception 'الجايزة دي للفايز بس'; end if;
  select * into v_r from public.draw_rounds where id = p_round_id;
  update public.draw_winners set claimed_at = coalesce(claimed_at, now()) where round_id = p_round_id and phone = v_me;
  return jsonb_build_object('title', v_r.reward_title, 'sponsor', v_r.sponsor_name, 'rank', v_w.rank,
    'name', v_w.name, 'phone', v_w.phone, 'code', v_w.prize_code, 'link', v_w.prize_link, 'drawn_at', v_r.drawn_at,
    'round_id', v_r.id);
end;
$$;
revoke all on function public.my_prize(uuid) from public;
grant execute on function public.my_prize(uuid) to anon, authenticated;

-- سحوباتي
create or replace function public.my_draws(p_phone text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public._require_me(p_phone);
  return coalesce((
    select jsonb_agg(jsonb_build_object('round_id', r.id, 'title', r.reward_title, 'status', r.status,
             'joined_at', e.joined_at, 'drawn_at', r.drawn_at, 'points_paid', e.points_paid,
             'won', exists (select 1 from public.draw_winners w where w.round_id = r.id and w.phone = p_phone))
             order by e.joined_at desc)
      from (select * from public.draw_entries where phone = p_phone order by joined_at desc limit 30) e
      join public.draw_rounds r on r.id = e.round_id), '[]'::jsonb);
end;
$$;
revoke all on function public.my_draws(text) from public;
grant execute on function public.my_draws(text) to anon, authenticated;

-- تعديل إعدادات الجايزة ينعكس على الجولة المفتوحة
create or replace function public._rewards_sync_round()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_r public.draw_rounds;
begin
  for v_r in select * from public.draw_rounds where reward_id = new.id and status = 'open' loop
    update public.draw_rounds
       set reward_title = new.title, points = new.points, deduct_points = new.deduct_points,
           min_participants = new.min_participants, winners_count = new.winners_count, sponsor_name = new.sponsor_name
     where id = v_r.id;
    if (select count(*) from public.draw_entries where round_id = v_r.id) >= new.min_participants then
      update public.draw_rounds set status = 'counting', draw_at = now() + public._draw_countdown() where id = v_r.id;
    end if;
  end loop;
  update public.draw_rounds
     set reward_title = new.title, sponsor_name = new.sponsor_name, winners_count = new.winners_count
   where reward_id = new.id and status = 'counting';
  return new;
end;
$$;
drop trigger if exists rewards_sync_round on public.rewards;
create trigger rewards_sync_round after update on public.rewards
  for each row execute function public._rewards_sync_round();

-- الإدارة: حالة كل السحوبات
create or replace function public.admin_draws()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_rw    record;
  v_r     public.draw_rounds;
  v_items jsonb := '[]'::jsonb;
begin
  if not public.is_admin() then raise exception 'لا تملك صلاحية تنفيذ هذه العملية'; end if;
  for v_rw in select id from public.rewards order by sort_order, created_at loop
    v_r := public._ensure_round(v_rw.id);
    if v_r.status = 'counting' and v_r.draw_at <= now() then
      perform public._run_draw(v_r.id);
      select * into v_r from public.draw_rounds where id = v_r.id;
    end if;
    v_items := v_items || jsonb_build_array(public._draw_item(v_r, null) || jsonb_build_object(
      'winners_full', coalesce((select jsonb_agg(jsonb_build_object('rank', w.rank, 'name', w.name, 'phone', w.phone,
                                  'code', w.prize_code, 'claimed', w.claimed_at is not null) order by w.rank)
                                  from public.draw_winners w where w.round_id = v_r.id), '[]'::jsonb),
      'entries', coalesce((select jsonb_agg(jsonb_build_object('name', e.name, 'phone', e.phone, 'at', e.joined_at) order by e.joined_at)
                             from public.draw_entries e where e.round_id = v_r.id), '[]'::jsonb),
      'codes', coalesce((select s.prize_codes from public.reward_secrets s where s.reward_id = v_rw.id), ''),
      'link', coalesce((select s.prize_link from public.reward_secrets s where s.reward_id = v_rw.id), '')));
  end loop;
  return jsonb_build_object('now', now(), 'items', v_items);
end;
$$;
revoke all on function public.admin_draws() from public;
grant execute on function public.admin_draws() to authenticated;

-- الإدارة: اسحب دلوقتي / جولة جديدة (بترجّع نقاط المشتركين لو الجولة لسه ماتسحبتش)
create or replace function public.admin_draw_action(p_reward_id uuid, p_action text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_r public.draw_rounds;
begin
  if not public.is_admin() then raise exception 'لا تملك صلاحية تنفيذ هذه العملية'; end if;
  v_r := public._ensure_round(p_reward_id);
  if v_r.id is null then raise exception 'الجايزة غير موجودة'; end if;
  select * into v_r from public.draw_rounds where id = v_r.id for update;

  if p_action = 'draw_now' then
    if v_r.status not in ('open', 'counting') then raise exception 'الجولة دي اتسحبت خلاص'; end if;
    if not exists (select 1 from public.draw_entries where round_id = v_r.id) then raise exception 'مفيش مشتركين لسه'; end if;
    update public.draw_rounds set status = 'counting', draw_at = now() where id = v_r.id;
    perform public._run_draw(v_r.id);
  elsif p_action = 'new_round' then
    if v_r.status in ('open', 'counting') then
      update public.members m set points = m.points + e.points_paid
        from public.draw_entries e where e.round_id = v_r.id and e.phone = m.phone and e.points_paid > 0;
    end if;
    update public.draw_rounds set status = 'cancelled' where id = v_r.id and status in ('open', 'counting');
    if v_r.status = 'drawn' then
      update public.draw_rounds set drawn_at = least(drawn_at, now() - public._draw_results_for() - interval '1 second') where id = v_r.id;
    end if;
    perform public._ensure_round(p_reward_id);
  else
    raise exception 'إجراء غير معروف';
  end if;
  return jsonb_build_object('ok', true);
end;
$$;
revoke all on function public.admin_draw_action(uuid, text) from public;
grant execute on function public.admin_draw_action(uuid, text) to authenticated;

revoke all on function public.admin_member_action(text, text, integer, text) from public;
grant execute on function public.admin_member_action(text, text, integer, text) to authenticated;

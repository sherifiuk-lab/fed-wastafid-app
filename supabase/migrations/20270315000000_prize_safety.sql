-- One prize for one person (2 January 2027). Nobody can be stopped from holding two phones and two lines, so what
-- is guarded is the prize: a cash prize is asked for from inside the winning account, a transfer number that another
-- account uses holds it for the admin, and the admin sees which accounts look like the same person and why.
-- Nothing here bans or rejects by itself. Safe to run again.

-- Which prizes are money sent to the winner -------------------------------------------------
alter table public.rewards add column if not exists cash boolean not null default false;
alter table public.draw_rounds add column if not exists cash boolean not null default false;

create or replace function public._round_cash()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.cash := coalesce((select w.cash from public.rewards w where w.id = new.reward_id), false);
  return new;
end;
$$;
drop trigger if exists draw_rounds_cash on public.draw_rounds;
create trigger draw_rounds_cash before insert on public.draw_rounds
  for each row execute function public._round_cash();

-- Changing it reaches the round that is on now, and winners whose result is still on show.
create or replace function public._reward_cash()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  update public.draw_rounds r set cash = new.cash
   where r.reward_id = new.id and r.cash is distinct from new.cash
     and (r.status in ('open', 'counting')
          or (r.status = 'drawn' and r.drawn_at > now() - public._draw_results_for()
              and not exists (select 1 from public.prize_claims c where c.round_id = r.id)));
  return null;
end;
$$;

create table if not exists public.prize_claims (
  round_id    uuid not null references public.draw_rounds (id) on delete cascade,
  phone       text not null,
  name        text not null default '',
  status      text not null default 'none' check (status in ('none', 'ready', 'review', 'paid', 'rejected')),
  method      text not null default '' check (method in ('', 'vodafone', 'instapay')),
  account     text not null default '',
  account_key text not null default '',
  full_name   text not null default '',
  reason      text not null default '',
  sent_at     timestamptz,
  reviewed_at timestamptz,
  reminded_at timestamptz,
  decided_at  timestamptz,
  primary key (round_id, phone)
);
create index if not exists prize_claims_key_idx on public.prize_claims (account_key) where account_key <> '';
alter table public.prize_claims enable row level security;
revoke all on public.prize_claims from anon, authenticated;

drop trigger if exists rewards_cash on public.rewards;
create trigger rewards_cash after update of cash on public.rewards
  for each row when (new.cash is distinct from old.cash) execute function public._reward_cash();

-- The condition, agreed to once -------------------------------------------------------------
create table if not exists public.draw_rule_ok (
  phone text primary key,
  at    timestamptz not null default now()
);
alter table public.draw_rule_ok enable row level security;
revoke all on public.draw_rule_ok from anon, authenticated;

create or replace function public.draw_rule(p_phone text, p_agree boolean default false)
returns boolean language plpgsql volatile security definer set search_path = public as $$
begin
  if p_phone is null then return false; end if;
  perform public._require_me(p_phone);
  if p_agree then
    insert into public.draw_rule_ok (phone) values (p_phone) on conflict do nothing;
  end if;
  return exists (select 1 from public.draw_rule_ok d where d.phone = p_phone);
end;
$$;

-- The network an account was on, as a code (never the address), for 30 days -------------------
create table if not exists public.member_nets (
  phone   text not null,
  ip_hash text not null,
  last_at timestamptz not null default now(),
  primary key (phone, ip_hash)
);
create index if not exists member_nets_ip_idx on public.member_nets (ip_hash);
alter table public.member_nets enable row level security;
revoke all on public.member_nets from anon, authenticated;

create or replace function public._note_net(p_phone text)
returns void language plpgsql security definer set search_path = public, extensions as $$
declare
  v_ip text;
begin
  if p_phone is null or coalesce(current_setting('request.headers', true), '') = '' then return; end if;
  v_ip := public._ip_hash();
  if v_ip is null or v_ip = encode(extensions.digest('unknown:fw', 'sha256'), 'hex') then return; end if;
  insert into public.member_nets as n (phone, ip_hash) values (p_phone, v_ip)
  on conflict (phone, ip_hash) do update set last_at = now() where n.last_at < now() - interval '1 hour';
exception when others then
  null; -- never in the way of what the member is doing
end;
$$;
create or replace function public._note_net_phone()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform public._note_net(new.phone);
  return null;
end;
$$;
create or replace function public._note_net_device()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.member_id is not null then
    perform public._note_net((select m.phone from public.members m where m.id = new.member_id));
  end if;
  return null;
end;
$$;
drop trigger if exists draw_entries_net on public.draw_entries;
create trigger draw_entries_net after insert on public.draw_entries
  for each row execute function public._note_net_phone();
drop trigger if exists member_sessions_net on public.member_sessions;
create trigger member_sessions_net after insert on public.member_sessions
  for each row execute function public._note_net_phone();
drop trigger if exists app_versions_net on public.app_versions;
create trigger app_versions_net after insert or update on public.app_versions
  for each row execute function public._note_net_device();

create or replace function public._member_nets_cleanup()
returns void language sql security definer set search_path = public as $$
  delete from public.member_nets where last_at < now() - interval '30 days';
$$;
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('fw-member-nets-cleanup', '33 2 * * *', 'select public._member_nets_cleanup()');
  end if;
end $$;

-- A deleted account leaves only the fact that a prize was paid, without the name and the number.
create or replace function public._erase_prize_data()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  delete from public.member_nets where phone = old.phone;
  delete from public.draw_rule_ok where phone = old.phone;
  delete from public.prize_claims where phone = old.phone and status <> 'paid';
  update public.prize_claims set account = '', account_key = '', full_name = '' where phone = old.phone;
  return old;
end;
$$;
drop trigger if exists members_erase_prize_data on public.members;
create trigger members_erase_prize_data after delete on public.members
  for each row execute function public._erase_prize_data();

-- Accounts that look like the same person ------------------------------------------------------
-- One way to write a transfer number: Arabic digits, spaces, +20 and @instapay make no difference.
create or replace function public._pay_clean(p text)
returns text language sql immutable set search_path = public as $$
  select regexp_replace(
           regexp_replace(translate(lower(coalesce(p, '')), '٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹', '01234567890123456789'), '\s+', '', 'g'),
           '^(\+|00)?20(1[0-9]{9})(@instapay)?$', '0\2\3');
$$;
create or replace function public._pay_key(p text)
returns text language sql immutable set search_path = public as $$
  select regexp_replace(public._pay_clean(p), '@instapay$', '');
$$;

create or replace function public._member_devices(p_phone text)
returns setof text language sql stable security definer set search_path = public as $$
  select d.device_id::text from public.device_uses d where d.phone = p_phone
  union select d.device_id::text from public.activity_devices d where d.phone = p_phone
  union select v.device from public.app_versions v join public.members m on m.id = v.member_id where m.phone = p_phone;
$$;
create or replace function public._device_phones(p_devices text[])
returns table (device text, phone text) language sql stable security definer set search_path = public as $$
  select d.device_id::text, d.phone from public.device_uses d where d.device_id::text = any (p_devices)
  union select d.device_id::text, d.phone from public.activity_devices d where d.device_id::text = any (p_devices)
  union select v.device, m.phone from public.app_versions v join public.members m on m.id = v.member_id
         where v.device = any (p_devices);
$$;

-- Other accounts with this account's transfer number, or whose own phone number it is.
create or replace function public._same_account(p_phone text)
returns table (phone text, kind text) language sql stable security definer set search_path = public as $$
  with mine as (
    select c.account_key as k from public.prize_claims c where c.phone = p_phone and c.account_key <> ''
    union select public._pay_key(w.account) from public.wallet_profiles w where w.phone = p_phone)
  select c.phone, 'same_account' from public.prize_claims c join mine on mine.k = c.account_key where c.phone <> p_phone
  union select w.phone, 'same_account' from public.wallet_profiles w join mine on mine.k = public._pay_key(w.account)
         where w.phone <> p_phone
  union select m.phone, 'member_number' from public.members m join mine on mine.k = m.phone
         where m.phone <> p_phone and m.pin_hash is not null
  union select c.phone, 'member_number' from public.prize_claims c where c.account_key = p_phone and c.phone <> p_phone
  union select w.phone, 'member_number' from public.wallet_profiles w
         where public._pay_key(w.account) = p_phone and w.phone <> p_phone;
$$;

-- Evidence weighs 3 (strong), 2 or 1 (weak). An account shows only from 3 up, so a friend who came by an invitation,
-- or a brother on the same Wi-Fi, is not an alert by that alone.
create or replace function public._linked_accounts(p_phone text)
returns jsonb language sql stable security definer set search_path = public as $$
  with dev as (select coalesce(array_agg(d), '{}') as ids from public._member_devices(p_phone) d),
  ev as (
    select s.phone, s.kind, 3 as w from public._same_account(p_phone) s
    union select o.phone, 'same_device', 3 from dev, public._device_phones(dev.ids) o where o.phone <> p_phone
    union select b.author, 'same_post', 3
      from public.posts a join public.posts b
        on b.created_at between a.created_at - interval '2 seconds' and a.created_at + interval '2 seconds'
       and b.author <> a.author and btrim(b.body) = btrim(a.body)
     where a.author = p_phone and char_length(btrim(a.body)) >= 3
    union select x.phone, 'joined_together', 2
      from (select b.phone from public.draw_entries a join public.draw_entries b
              on b.round_id = a.round_id and b.phone <> a.phone
             and b.joined_at between a.joined_at - interval '20 seconds' and a.joined_at + interval '20 seconds'
             where a.phone = p_phone group by b.phone having count(*) >= 2) x
    union select case when r.new_phone = p_phone then r.inviter_phone else r.new_phone end, 'opened_link', 2
      from public.referral_signups r where p_phone in (r.new_phone, r.inviter_phone)
    union select o.sharer_phone, 'opened_link', 2
      from dev, public.ad_opens o where o.device_id::text = any (dev.ids) and o.sharer_phone <> p_phone
    union select d.phone, 'opened_link', 2
      from public._device_phones(array(select distinct o.device_id::text from public.ad_opens o
                                        where o.sharer_phone = p_phone)) d
     where d.phone <> p_phone
    union select n.phone, 'same_name', 2
      from (select c.phone, c.full_name from public.prize_claims c where c.full_name <> ''
            union select w.phone, w.full_name from public.wallet_profiles w) n
      join (select c.full_name from public.prize_claims c where c.phone = p_phone and c.full_name <> ''
            union select w.full_name from public.wallet_profiles w where w.phone = p_phone) me
        on regexp_replace(btrim(me.full_name), '\s+', ' ', 'g') = regexp_replace(btrim(n.full_name), '\s+', ' ', 'g')
     where n.phone <> p_phone
    union select b.phone, 'same_network', 1
      from public.member_nets a join public.member_nets b on b.ip_hash = a.ip_hash and b.phone <> a.phone
     where a.phone = p_phone
       -- A network with many accounts on it is a mobile operator or a café.
       and (select count(*) from public.member_nets c where c.ip_hash = a.ip_hash) <= 5),
  acc as (
    select e.phone, sum(e.w) as score, jsonb_agg(jsonb_build_object('kind', e.kind, 'weight', e.w) order by e.w desc, e.kind) as why
      from ev e group by e.phone having sum(e.w) >= 3)
  select coalesce(jsonb_agg(x.j order by x.score desc, x.phone), '[]'::jsonb)
    from (select a.score, a.phone, jsonb_build_object('phone', m.phone, 'name', m.name, 'governorate', m.governorate,
                   'registered_at', coalesce(m.registered_at, m.created_at), 'score', a.score, 'why', a.why) as j
            from acc a join public.members m on m.phone = a.phone and m.pin_hash is not null
           order by a.score desc, a.phone limit 5) x;
$$;

-- The winner ------------------------------------------------------------------------------------
create or replace function public.my_cash_prizes(p_phone text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if p_phone is null then return '[]'::jsonb; end if;
  perform public._require_me(p_phone);
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'round_id', r.id, 'title', r.reward_title, 'drawn_at', r.drawn_at,
             -- The winner isn't told what a review found.
             'status', case coalesce(c.status, 'none') when 'ready' then 'sent' else coalesce(c.status, 'none') end,
             'method', coalesce(c.method, ''), 'tail', right(coalesce(c.account_key, ''), 4),
             'reason', case when c.status = 'rejected' then c.reason else '' end,
             'at', coalesce(c.decided_at, c.sent_at, r.drawn_at)) order by r.drawn_at desc)
      from public.draw_rounds r
      left join public.prize_claims c on c.round_id = r.id and c.phone = p_phone
     where r.cash and r.status = 'drawn' and r.drawn_at > now() - interval '60 days'
       and (c.status = 'rejected'
            or exists (select 1 from public.draw_winners w where w.round_id = r.id and w.phone = p_phone))), '[]'::jsonb);
end;
$$;

create or replace function public.prize_send(
  p_phone text, p_round_id uuid, p_method text, p_account text, p_full_name text, p_confirm boolean)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare
  v_account text := public._pay_clean(p_account);
  v_key     text := public._pay_key(p_account);
  v_name    text := regexp_replace(btrim(coalesce(p_full_name, '')), '\s+', ' ', 'g');
  v_winner  public.draw_winners;
  v_round   public.draw_rounds;
  v_status  text;
  v_hold    boolean;
begin
  if p_phone is null then
    raise exception 'انتهت الجلسة، سجّل الدخول مرة أخرى' using errcode = '28000';
  end if;
  perform public._require_me(p_phone);
  select * into v_round from public.draw_rounds r where r.id = p_round_id and r.cash;
  select * into v_winner from public.draw_winners w where w.round_id = p_round_id and w.phone = p_phone for update;
  if v_round.id is null or v_winner.phone is null then
    raise exception 'الجايزة دي للفايز بس';
  end if;
  if coalesce(p_method, '') not in ('vodafone', 'instapay') then
    raise exception 'اختار فودافون كاش أو إنستاباي';
  end if;
  if p_method = 'vodafone' and v_account !~ '^01[0-9]{9}$' then
    raise exception 'رقم فودافون كاش لازم 11 رقم ويبدأ بـ 01';
  end if;
  if p_method = 'instapay' and v_account !~ '^(01[0-9]{9}(@instapay)?|[a-z0-9._-]{3,40}@instapay)$' then
    raise exception 'اكتب رقم إنستاباي أو العنوان (مثلاً name@instapay)';
  end if;
  if char_length(v_name) not between 6 and 80 or v_name !~ '\s' then
    raise exception 'اكتب اسمك بالكامل زي ما هو في المحفظة';
  end if;
  if not coalesce(p_confirm, false) then
    raise exception 'علّم إن الرقم باسمك';
  end if;

  -- Two accounts sending the same number together wait for each other.
  perform pg_advisory_xact_lock(hashtext('fw-pay-' || v_key));
  select c.status into v_status from public.prize_claims c where c.round_id = p_round_id and c.phone = p_phone for update;
  if coalesce(v_status, 'none') <> 'none' then
    raise exception 'بياناتك وصلت قبل كده، لو فيها غلطة كلّم الإدارة';
  end if;
  insert into public.prize_claims as c (round_id, phone, name, status, method, account, account_key, full_name, sent_at)
  values (p_round_id, p_phone, v_winner.name, 'ready', p_method, v_account, v_key, v_name, now())
  on conflict (round_id, phone) do update
    set name = excluded.name, status = 'ready', method = excluded.method, account = excluded.account,
        account_key = excluded.account_key, full_name = excluded.full_name, sent_at = now(),
        reviewed_at = null, decided_at = null, reason = '';
  v_hold := exists (select 1 from public._same_account(p_phone));
  if v_hold then
    update public.prize_claims c set status = 'review' where c.round_id = p_round_id and c.phone = p_phone;
    -- The other account's prize waits too, unless the admin already passed it.
    update public.prize_claims c set status = 'review'
     where c.account_key = v_key and c.phone <> p_phone and c.status = 'ready' and c.reviewed_at is null;
  end if;
  update public.draw_winners w set claimed_at = coalesce(w.claimed_at, now())
   where w.round_id = p_round_id and w.phone = p_phone;
  insert into public.admin_notifications (title, body)
  values (case when v_hold then '⚠ جايزة واقفة للمراجعة: ' else '🎁 فايز كتب بيانات التحويل: ' end || v_round.reward_title,
          v_winner.name || ' (' || p_phone || ')، من الإدارة ← استلام الجوايز');
  return public.my_cash_prizes(p_phone);
end;
$$;

-- The admin -------------------------------------------------------------------------------------
create or replace function public.admin_prizes()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then
    raise exception 'لا تملك صلاحية تنفيذ هذه العملية';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'round_id', x.round_id, 'rank', x.rank, 'title', x.reward_title, 'drawn_at', x.drawn_at,
             'phone', x.phone, 'name', x.name, 'governorate', coalesce(m.governorate, ''),
             'registered_at', coalesce(m.registered_at, m.created_at),
             'status', x.status, 'method', x.method, 'account', x.account, 'full_name', x.full_name,
             'reason', x.reason, 'sent_at', x.sent_at, 'decided_at', x.decided_at,
             'passed', x.reviewed_at is not null, 'replaced', x.rank is null,
             'links', case when x.status in ('none', 'ready', 'review') then public._linked_accounts(x.phone)
                           else '[]'::jsonb end)
           order by x.drawn_at desc, x.round_id, x.rank nulls last)
      from (select r.id as round_id, r.reward_title, r.drawn_at, w.rank, coalesce(w.phone, c.phone) as phone,
                   coalesce(w.name, c.name) as name, coalesce(c.status, 'none') as status,
                   coalesce(c.method, '') as method, coalesce(c.account, '') as account,
                   coalesce(c.full_name, '') as full_name, coalesce(c.reason, '') as reason,
                   c.sent_at, c.decided_at, c.reviewed_at
              from (select * from public.draw_winners dw
                     where dw.round_id in (select q.id from public.draw_rounds q where q.cash)) w
              full join public.prize_claims c on c.round_id = w.round_id and c.phone = w.phone
              join public.draw_rounds r on r.id = coalesce(w.round_id, c.round_id)
             where r.cash and r.status = 'drawn' and r.drawn_at > now() - interval '60 days'
             order by r.drawn_at desc, w.rank limit 200) x
      left join public.members m on m.phone = x.phone), '[]'::jsonb);
end;
$$;

create or replace function public.admin_prize_action(
  p_round_id uuid, p_phone text, p_action text, p_reason text default '')
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare
  v_round  public.draw_rounds;
  v_winner public.draw_winners;
  v_claim  public.prize_claims;
  v_status text;
  v_reason text := left(btrim(coalesce(p_reason, '')), 200);
  v_links  text[];
  v_new    record;
begin
  if not public.is_admin() then
    raise exception 'لا تملك صلاحية تنفيذ هذه العملية';
  end if;
  select * into v_round from public.draw_rounds r where r.id = p_round_id and r.cash for update;
  select * into v_winner from public.draw_winners w where w.round_id = p_round_id and w.phone = p_phone for update;
  if v_round.id is null or v_winner.phone is null then
    raise exception 'الفايز ده مش موجود، حدّث الصفحة';
  end if;
  select * into v_claim from public.prize_claims c where c.round_id = p_round_id and c.phone = p_phone for update;
  v_status := coalesce(v_claim.status, 'none');
  if v_status = 'paid' then
    raise exception 'الجايزة دي اتحوّلت خلاص';
  end if;

  if p_action = 'replace' then
    if v_status <> 'rejected' then
      raise exception 'ارفض الجايزة الأول، وبعدها اسحب فايز بديل';
    end if;
    select coalesce(array_agg(l ->> 'phone'), '{}') into v_links
      from jsonb_array_elements(public._linked_accounts(p_phone)) l;
    select e.phone, e.name into v_new
      from public.draw_entries e join public.members m on m.phone = e.phone
     where e.round_id = p_round_id
       and (m.banned_until is null or m.banned_until <= now())
       and not (e.phone = any (v_links))
       and not exists (select 1 from public.draw_winners w where w.round_id = p_round_id and w.phone = e.phone)
       and not exists (select 1 from public.prize_claims c
                        where c.round_id = p_round_id and c.phone = e.phone and c.status = 'rejected')
     order by gen_random_uuid() limit 1;
    if v_new.phone is null then
      raise exception 'مفيش مشتركين تانيين في السحب ده';
    end if;
    update public.draw_winners w set phone = v_new.phone, name = v_new.name, claimed_at = null
     where w.round_id = p_round_id and w.rank = v_winner.rank;
    perform public._notify(v_new.phone, 'draw_win', '🎉 مبروك! كسبت',
      'اتسحبت فايز بديل في «' || v_round.reward_title || '». افتح الجوايز واكتب رقم التحويل.',
      public._draw_route(v_round), true);
    insert into public.admin_notifications (title, body)
    values ('🎲 فايز بديل: ' || v_round.reward_title,
            v_new.name || ' (' || v_new.phone || ') بدل ' || v_winner.name || ' (' || p_phone || ')');
    return jsonb_build_object('ok', true, 'name', v_new.name);
  end if;

  if p_action = 'remind' then
    if v_status <> 'none' then
      raise exception 'الفايز كتب بياناته خلاص';
    end if;
    if v_claim.reminded_at > now() - interval '6 hours' then
      raise exception 'التذكير اتبعت من شوية، استنى 6 ساعات';
    end if;
    insert into public.prize_claims (round_id, phone, name, reminded_at)
    values (p_round_id, p_phone, v_winner.name, now())
    on conflict (round_id, phone) do update set reminded_at = now();
    perform public._notify(p_phone, 'draw_win', '🎁 جايزتك مستنياك',
      'كسبت «' || v_round.reward_title || '». افتح الجوايز واكتب رقم التحويل علشان نبعتهالك.',
      public._draw_route(v_round), true);

  elsif p_action = 'approve' then
    if v_status not in ('review', 'ready', 'rejected') then
      raise exception 'الفايز لسه ماكتبش بياناته';
    end if;
    update public.prize_claims c
       set status = case when c.account = '' then 'none' else 'ready' end,
           reviewed_at = now(), decided_at = null, reason = ''
     where c.round_id = p_round_id and c.phone = p_phone;
    if v_status = 'rejected' then
      perform public._notify(p_phone, 'draw_win', '✓ جايزتك رجعتلك',
        'راجعنا جايزة «' || v_round.reward_title || '» وهي من حقك.', public._draw_route(v_round), true);
    end if;

  elsif p_action = 'again' then
    if v_status not in ('review', 'ready') then
      raise exception 'الفايز لسه ماكتبش بياناته';
    end if;
    update public.prize_claims c
       set status = 'none', method = '', account = '', account_key = '', full_name = '', sent_at = null, reviewed_at = null
     where c.round_id = p_round_id and c.phone = p_phone;
    perform public._notify(p_phone, 'draw_win', '✏️ اكتب رقم التحويل تاني',
      'معرفناش نحوّل جايزة «' || v_round.reward_title || '». افتح الجوايز واكتب البيانات من جديد.',
      public._draw_route(v_round), true);

  elsif p_action = 'paid' then
    if v_status = 'review' then
      raise exception 'الجايزة واقفة للمراجعة، وافق عليها الأول';
    elsif v_status = 'rejected' then
      raise exception 'الجايزة دي مرفوضة';
    end if;
    insert into public.prize_claims (round_id, phone, name, status, decided_at)
    values (p_round_id, p_phone, v_winner.name, 'paid', now())
    on conflict (round_id, phone) do update set status = 'paid', decided_at = now();
    update public.draw_winners w set claimed_at = coalesce(w.claimed_at, now())
     where w.round_id = p_round_id and w.phone = p_phone;
    perform public._notify(p_phone, 'draw_win', '💵 جايزتك اتحوّلت',
      'حوّلنالك جايزة «' || v_round.reward_title || '». مبروك!', public._draw_route(v_round), true);

  elsif p_action = 'reject' then
    if char_length(v_reason) < 3 then
      raise exception 'اكتب سبب الرفض، الفايز هيشوفه';
    end if;
    if v_status = 'rejected' then
      raise exception 'الجايزة دي مرفوضة';
    end if;
    insert into public.prize_claims (round_id, phone, name, status, reason, decided_at)
    values (p_round_id, p_phone, v_winner.name, 'rejected', v_reason, now())
    on conflict (round_id, phone) do update
      set status = 'rejected', reason = excluded.reason, decided_at = now(), reviewed_at = now();
    perform public._notify(p_phone, 'draw_win', 'الجايزة اترفضت',
      'جايزة «' || v_round.reward_title || '» اترفضت. السبب: ' || v_reason || '. لو فيه غلط كلّم الإدارة.',
      public._draw_route(v_round), true);
  else
    raise exception 'إجراء غير معروف';
  end if;
  return jsonb_build_object('ok', true);
end;
$$;

-- The public view of a draw also says the prize is money; nothing else in it changes.
do $do$
declare
  v_def text := replace(pg_get_functiondef('public._draw_item(public.draw_rounds, text)'::regprocedure), E'\r', '');
begin
  if position('''cash'', p_round.cash' in v_def) = 0 then
    if position(E'    ''live_only'', w.live_only,\n' in v_def) = 0 then
      raise exception 'prize_safety: unexpected _draw_item text';
    end if;
    execute replace(v_def, E'    ''live_only'', w.live_only,\n',
                    E'    ''live_only'', w.live_only,\n    ''cash'', p_round.cash,\n');
  end if;
end;
$do$;

revoke all on function public._round_cash(), public._reward_cash(), public._note_net(text), public._note_net_phone(),
  public._note_net_device(), public._member_nets_cleanup(), public._erase_prize_data(), public._pay_clean(text),
  public._pay_key(text), public._member_devices(text), public._device_phones(text[]), public._same_account(text),
  public._linked_accounts(text) from public, anon, authenticated;
revoke all on function public.draw_rule(text, boolean), public.my_cash_prizes(text),
  public.prize_send(text, uuid, text, text, text, boolean), public.admin_prizes(),
  public.admin_prize_action(uuid, text, text, text) from public, anon;
grant execute on function public.draw_rule(text, boolean), public.my_cash_prizes(text),
  public.prize_send(text, uuid, text, text, text, boolean) to anon, authenticated;
grant execute on function public.admin_prizes(), public.admin_prize_action(uuid, text, text, text) to authenticated;
notify pgrst, 'reload schema';

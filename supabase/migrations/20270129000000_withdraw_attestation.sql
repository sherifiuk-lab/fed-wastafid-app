-- The first withdrawal no longer asks for the national ID (12 Dec 2026).
-- Instead the member writes their full name and confirms that the wallet is in their name and the
-- details are right («أقر إن ...»). The admin checks that the name shown by Vodafone Cash or
-- InstaPay at transfer time matches the full name before paying.
-- * wallet_profiles.national_id is now optional; confirmed_at records the confirmation.
-- * wallet_withdraw takes p_confirm (default false). Old cached apps that still send a valid
--   national ID keep working without it.
-- * admin_monetize adds prev_account: the account of the member's last paid request, so the admin
--   sees when the payout number changed.
-- National IDs already stored stay as they are. To erase them later:
--   update public.wallet_profiles set national_id = null;
-- Re-runnable.

alter table public.wallet_profiles alter column national_id drop not null;
alter table public.wallet_profiles add column if not exists confirmed_at timestamptz;

drop function if exists public.wallet_withdraw(text, text, text, text, text);

create or replace function public.wallet_withdraw(
  p_phone text, p_method text, p_account text, p_full_name text, p_national_id text,
  p_confirm boolean default false)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  r jsonb := public._monetize_rules();
  w jsonb;
  v_prof public.wallet_profiles;
  v_account text := regexp_replace(trim(coalesce(p_account, '')), '\s+', '', 'g');
  v_nid text := nullif(trim(coalesce(p_national_id, '')), '');
  v_amount integer;
begin
  perform public._require_me(p_phone);
  if not (r ->> 'enabled')::boolean then
    raise exception 'تحقيق الربح متوقف دلوقتي' using errcode = '22023';
  end if;
  if p_method not in ('vodafone', 'instapay') then
    raise exception 'اختار فودافون كاش أو إنستاباي' using errcode = '22023';
  end if;
  if p_method = 'vodafone' and v_account !~ '^01[0-9]{9}$' then
    raise exception 'رقم فودافون كاش لازم 11 رقم ويبدأ بـ 01' using errcode = '22023';
  end if;
  if p_method = 'instapay' and v_account !~ '^(01[0-9]{9}|[A-Za-z0-9._-]{3,40}@instapay)$' then
    raise exception 'اكتب رقم إنستاباي أو العنوان (مثلاً name@instapay)' using errcode = '22023';
  end if;
  perform 1 from public.members m where m.phone = p_phone for update;

  select * into v_prof from public.wallet_profiles w where w.phone = p_phone;
  if v_prof.phone is null then
    if char_length(trim(coalesce(p_full_name, ''))) < 6 or trim(p_full_name) !~ '\s' then
      raise exception 'اكتب اسمك الرباعي زي البطاقة' using errcode = '22023';
    end if;
    if coalesce(p_confirm, false) then
      v_nid := null;
    elsif v_nid is null then
      raise exception 'علّم على الإقرار إن المحفظة باسمك' using errcode = '22023';
    elsif v_nid !~ '^[23][0-9]{13}$' then
      raise exception 'الرقم القومي لازم 14 رقم' using errcode = '22023';
    end if;
    insert into public.wallet_profiles (phone, full_name, national_id, method, account, confirmed_at)
    values (p_phone, trim(p_full_name), v_nid, p_method, v_account,
            case when coalesce(p_confirm, false) then now() end);
  else
    update public.wallet_profiles set method = p_method, account = v_account, updated_at = now(),
                                      confirmed_at = case when coalesce(p_confirm, false) then now()
                                                          else confirmed_at end
     where phone = p_phone;
  end if;
  select * into v_prof from public.wallet_profiles w where w.phone = p_phone;

  if exists (select 1 from public.payout_requests p where p.phone = p_phone and p.status = 'pending') then
    raise exception 'عندك طلب سحب لسه بيتراجع' using errcode = '22023';
  end if;
  w := public.my_wallet(p_phone);
  v_amount := (w ->> 'available')::int;
  if v_amount < 100 then
    raise exception 'مفيش فلوس متاحة للسحب دلوقتي' using errcode = '22023';
  end if;
  insert into public.payout_requests (phone, amount, method, account, full_name)
  values (p_phone, v_amount, p_method, v_account, v_prof.full_name);
  return public.my_wallet(p_phone);
end;
$$;

revoke execute on function public.wallet_withdraw(text, text, text, text, text, boolean)
  from public, anon, authenticated;
grant execute on function public.wallet_withdraw(text, text, text, text, text, boolean)
  to anon, authenticated;

create or replace function public.admin_monetize()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_app_cap integer := least(1440, greatest(30, public._setting_int('level_app_cap_minutes', 240))) * 60;
begin
  if not public.is_admin() then
    raise exception 'لا تملك صلاحية تنفيذ هذه العملية';
  end if;
  return jsonb_build_object(
    'rules', public._monetize_rules(),
    'month_converted', (select coalesce(sum(t.amount), 0) from public.wallet_tx t
                         where t.kind = 'convert' and t.created_at >= public._cairo_month_start()),
    'month_paid', (select coalesce(sum(p.amount), 0) from public.payout_requests p
                    where p.status = 'paid' and p.decided_at >= public._cairo_month_start()),
    'wallets_total', (select coalesce(sum(case when t.kind = 'convert' then t.amount else -t.amount end), 0)
                        from public.wallet_tx t),
    'members', (select count(distinct t.phone) from public.wallet_tx t),
    'requests', (select coalesce(jsonb_agg(x order by (x ->> 'status') <> 'pending', x ->> 'at' desc), '[]'::jsonb)
                   from (select jsonb_build_object(
                           'id', p.id, 'phone', p.phone, 'name', m.name, 'full_name', p.full_name,
                           'national_id', w.national_id, 'amount', p.amount, 'method', p.method,
                           'account', p.account, 'status', p.status, 'note', p.note, 'at', p.created_at,
                           'confirmed', w.confirmed_at is not null,
                           'prev_account', (select q.account from public.payout_requests q
                                             where q.phone = p.phone and q.status = 'paid'
                                               and q.created_at < p.created_at
                                             order by q.created_at desc limit 1),
                           'joined_days', (current_date - m.created_at::date),
                           'hours', (public._member_level(p.phone) ->> 'hours')::numeric,
                           'capped_days', (select count(*) from public.activity_days a
                                            where a.phone = p.phone and a.day > public._cairo_today() - 30
                                              and a.app_seconds >= v_app_cap),
                           'paid_before', (select count(*) from public.payout_requests q
                                            where q.phone = p.phone and q.status = 'paid'),
                           'same_name', (select count(distinct q.phone) from public.wallet_profiles q
                                          where q.national_id = w.national_id or q.account = p.account) - 1,
                           'earned', (select coalesce(jsonb_object_agg(e.reason, e.pts), '{}'::jsonb)
                                        from (select l.reason, sum(l.delta) as pts from public.points_ledger l
                                               where l.phone = p.phone and l.delta > 0
                                               group by l.reason) e)) as x
                           from public.payout_requests p
                           join public.members m on m.phone = p.phone
                           left join public.wallet_profiles w on w.phone = p.phone
                          where p.status = 'pending' or p.created_at > now() - interval '60 days'
                          order by p.created_at desc
                          limit 100) s));
end;
$$;

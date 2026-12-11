-- Security (review of 11 Dec 2026): limit wrong-PIN attempts per network, not only per account.
-- Before: 5 wrong PINs locked one account for 15 minutes, but one device could try a common
-- PIN (1234...) on every account, or lock any member out, without limit.
-- Now: at most 30 wrong PINs per network (IP) every 15 minutes. The limit is wide because
-- Egyptian mobile networks put many people behind one IP. The per-account lock is unchanged.
-- Also check_phones (is this number already a member?) now answers only signed-in members,
-- so nobody can list members' numbers 2000 at a time without an account.
-- Undo: re-create login_account and check_phones without the new lines (bodies as on 11 Dec 2026),
--       then drop table public.login_failures.

create table if not exists public.login_failures (
  id      bigint generated always as identity primary key,
  ip_hash text not null,
  at      timestamptz not null default now()
);
create index if not exists login_failures_ip_at_idx on public.login_failures (ip_hash, at);
alter table public.login_failures enable row level security;
revoke all on public.login_failures from anon, authenticated;

create or replace function public.login_account(p_phone text, p_pin text)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public', 'extensions'
as $function$
declare
  v_m  public.members;
  v_ip text := public._ip_hash();
  -- Requests that reach us without an IP all share one hash: never block them together.
  v_ip_known boolean := v_ip is distinct from encode(extensions.digest('unknown:fw', 'sha256'), 'hex');
begin
  if v_ip_known and (select count(*) from public.login_failures f
                      where f.ip_hash = v_ip and f.at > now() - interval '15 minutes') >= 30 then
    return jsonb_build_object('error', 'محاولات كثيرة خاطئة من نفس الشبكة، حاول بعد 15 دقيقة');
  end if;

  select * into v_m from public.members m where m.phone = p_phone;
  if not found or v_m.pin_hash is null then
    raise exception 'هذا الرقم غير مسجل، أنشئ حساباً جديداً';
  end if;

  if v_m.banned_until is not null and v_m.banned_until > now() then
    return jsonb_build_object('error',
      'حسابك موقوف مؤقتاً لحد '
      || to_char(v_m.banned_until at time zone 'Africa/Cairo', 'YYYY-MM-DD HH24:MI')
      || coalesce(' — ' || nullif(v_m.ban_reason, ''), ''));
  end if;

  if v_m.locked_until is not null and v_m.locked_until > now() then
    return jsonb_build_object('error',
      'محاولات كثيرة خاطئة، حاول بعد '
      || ceil(extract(epoch from (v_m.locked_until - now())) / 60) || ' دقيقة');
  end if;

  if extensions.crypt(coalesce(p_pin, ''), v_m.pin_hash) <> v_m.pin_hash then
    if v_ip_known then
      insert into public.login_failures (ip_hash) values (v_ip);
      -- Housekeeping without a cron job.
      if random() < 0.01 then
        delete from public.login_failures where at < now() - interval '1 day';
      end if;
    end if;
    -- The counter is computed from the row being updated so concurrent attempts all count.
    update public.members
       set failed_logins = case when failed_logins + 1 >= 5 then 0 else failed_logins + 1 end,
           locked_until  = case when failed_logins + 1 >= 5
                                then now() + interval '15 minutes' end
     where phone = p_phone;
    if v_m.failed_logins + 1 >= 5 then
      return jsonb_build_object('error', 'محاولات كثيرة خاطئة، تم قفل الدخول 15 دقيقة');
    end if;
    return jsonb_build_object('error',
      'الكود السري غير صحيح (متبقي ' || (4 - v_m.failed_logins) || ' محاولات)');
  end if;

  update public.members set failed_logins = 0, locked_until = null where phone = p_phone;
  return public._account_payload(p_phone, public._new_session(p_phone));
end;
$function$;

create or replace function public.check_phones(p_phones text[])
 returns text[]
 language sql
 stable security definer
 set search_path to 'public'
as $function$
  select case when public._session_phone() is null then '{}'::text[]
              else (select coalesce(array_agg(m.phone), '{}')
                      from public.members m
                     where m.phone = any (p_phones[1:2000]))
         end;
$function$;

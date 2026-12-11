-- Wrong PINs are limited per network (IP), and check_phones answers only signed-in members
-- (20270116000000_login_ip_limit). Run with: supabase test db
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(9);

create function pg_temp.hdr(p_token text, p_ip text) returns void language sql as $$
  select set_config('request.headers',
                    json_build_object('x-fw-token', coalesce(p_token, ''), 'cf-connecting-ip', p_ip)::text, true);
$$;

-- 8 members, each with PIN 1234.
select pg_temp.hdr(null, '10.0.0.9');
select register_account('عضو ' || i, '0101000000' || i, null, '1234', null) from generate_series(0, 7) i;

-- 29 wrong PINs from one network (4 per account, so no account gets locked).
select pg_temp.hdr(null, '10.0.0.66');
select login_account('0101000000' || (n % 8), '0000') from generate_series(0, 28) n;
select is((select count(*)::int from login_failures), 29, 'each wrong PIN is recorded once');
select ok(login_account('01010000007', '1234') ? 'token',
  'below the limit, the right PIN still signs in from that network');

select login_account('01010000006', '0000');
select is(login_account('01010000005', '1234') ->> 'error',
  'محاولات كثيرة خاطئة من نفس الشبكة، حاول بعد 15 دقيقة',
  'after 30 wrong PINs the network must wait, even with the right PIN');

select pg_temp.hdr(null, '10.0.0.77');
select ok(login_account('01010000005', '1234') ? 'token', 'another network is not affected');

update login_failures set at = now() - interval '16 minutes';
select pg_temp.hdr(null, '10.0.0.66');
select ok(login_account('01010000004', '1234') ? 'token', 'the network can try again after 15 minutes');

-- Without any IP header, nobody is blocked together.
select set_config('request.headers', '{}', true);
select login_account('01010000003', '0000') from generate_series(1, 3);
select is((select count(*)::int from login_failures
            where ip_hash = encode(extensions.digest('unknown:fw', 'sha256'), 'hex')), 0,
  'requests without an IP are not counted together');

-- check_phones ----------------------------------------------------------
select pg_temp.hdr(null, '10.0.0.9');
select is(check_phones(array['01010000001', '01099999999']), '{}'::text[],
  'without a session check_phones reveals nothing');
select pg_temp.hdr(login_account('01010000001', '1234') ->> 'token', '10.0.0.9');
select is(check_phones(array['01010000001', '01099999999']), array['01010000001'],
  'a signed-in member still sees which numbers are members');

select is(
  (select count(*)::int from information_schema.role_table_grants
    where table_name = 'login_failures' and grantee in ('anon', 'authenticated')),
  0, 'the browser cannot read or write login_failures');

select * from finish();
rollback;

-- Client error log (20270125000000_client_errors). Run with: supabase test db
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(8);

create function pg_temp.hdr(p_token text, p_ip text) returns void language sql as $$
  select set_config('request.headers',
                    json_build_object('x-fw-token', coalesce(p_token, ''), 'cf-connecting-ip', p_ip)::text, true);
$$;
create temp table tok as select null::text as token;

select pg_temp.hdr(null, '10.7.0.1');
update tok set token = register_account('أحمد', '01000000071', null, '1111', null) ->> 'token';

-- A member's report keeps their id, never their phone.
select pg_temp.hdr((select token from tok), '10.7.0.1');
select log_client_error('TypeError: x is undefined', 'at TreePage', '#/tree', 'abc1234', 'android');
select is(
  (select member_id from client_errors where message = 'TypeError: x is undefined'),
  (select id from members where phone = '01000000071'),
  'a signed-in report keeps the member id');

-- Signed out: no id.
select pg_temp.hdr(null, '10.7.0.2');
select log_client_error('signed out crash', '', '#/', 'abc1234', 'web');
select is((select member_id from client_errors where message = 'signed out crash'), null::uuid,
  'a signed-out report has no member');

-- Long text is cut short.
select log_client_error(repeat('m', 900), repeat('s', 5000), repeat('p', 400), repeat('v', 99), repeat('x', 99));
select is((select length(message) || '/' || length(stack) || '/' || length(page) || '/' || length(version)
             from client_errors where message like 'mmm%'),
  '500/2000/200/40', 'each field is cut short');

-- One network: at most 20 reports a minute, and more are not an error.
select pg_temp.hdr(null, '10.7.0.3');
select log_client_error('loop', '', '#/', '', '') from generate_series(1, 30);
select is((select count(*)::int from client_errors where message = 'loop'), 20,
  'one network sends at most 20 reports a minute');
select lives_ok($$select log_client_error('loop', '', '#/', '', '')$$, 'a report above the limit is not an error');

-- Private: the browser can only add, never read.
select ok(has_function_privilege('anon', 'public.log_client_error(text, text, text, text, text)', 'execute'),
  'anyone can send a report');
select is(
  (select count(*)::int from information_schema.role_table_grants
    where table_name = 'client_errors' and grantee in ('anon', 'authenticated')),
  0, 'the browser cannot read client_errors');
select ok((select relrowsecurity from pg_class where oid = 'public.client_errors'::regclass),
  'RLS is on');

select * from finish();
rollback;

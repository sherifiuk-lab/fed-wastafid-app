-- App version per device (20270128000000_app_versions). Run with: supabase test db
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(8);

create function pg_temp.hdr(p_token text, p_ip text) returns void language sql as $$
  select set_config('request.headers',
                    json_build_object('x-fw-token', coalesce(p_token, ''), 'cf-connecting-ip', p_ip)::text, true);
$$;
create temp table tok as select null::text as token;

select pg_temp.hdr(null, '10.8.0.1');
update tok set token = register_account('سارة', '01000000081', null, '1111', null) ->> 'token';

-- Signed out: a row with no member.
select log_app_open('device-aaaa-0001', 'abc1234', 'android', '1.0.6-site+push.n1');
select is((select version || '/' || platform || '/' || app || '/' || coalesce(member_id::text, '-')
             from app_versions where device = 'device-aaaa-0001'),
  'abc1234/android/1.0.6-site+push.n1/-', 'a signed-out open is kept without a member');

-- Same device, new version, signed in: one row, updated.
select pg_temp.hdr((select token from tok), '10.8.0.1');
select log_app_open('device-aaaa-0001', 'def5678', 'android', '1.0.6-site+push.n1');
select is((select count(*)::int from app_versions where device = 'device-aaaa-0001'), 1,
  'one row per device');
select is((select version from app_versions where device = 'device-aaaa-0001'), 'def5678',
  'the row has the newest version');
select is((select member_id from app_versions where device = 'device-aaaa-0001'),
  (select id from members where phone = '01000000081'), 'a signed-in open keeps the member id');

-- A bad device id is ignored.
select log_app_open('bad id; drop', 'x', 'web', '');
select is((select count(*)::int from app_versions where version = 'x'), 0, 'a bad device id is ignored');

-- One network: at most 30 a minute, and more are not an error.
select pg_temp.hdr(null, '10.8.0.2');
select log_app_open('device-loop-' || lpad(i::text, 4, '0'), 'loop', 'web', '') from generate_series(1, 40) i;
select is((select count(*)::int from app_versions where version = 'loop'), 30,
  'one network sends at most 30 a minute');

-- Private: the browser can only send, never read.
select is(
  (select count(*)::int from information_schema.role_table_grants
    where table_name = 'app_versions' and grantee in ('anon', 'authenticated')),
  0, 'the browser cannot read app_versions');
select ok((select relrowsecurity from pg_class where oid = 'public.app_versions'::regclass), 'RLS is on');

select * from finish();
rollback;

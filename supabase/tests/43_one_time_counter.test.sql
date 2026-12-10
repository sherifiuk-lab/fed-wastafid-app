-- One time counter: activity_ping_v2 feeds «مستواك» and «ميلادي» from one ping. Run with: supabase test db
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(9);

create function pg_temp.hdr(p_token text) returns void language sql as $$
  select set_config('request.headers',
                    json_build_object('x-fw-token', coalesce(p_token, ''), 'cf-connecting-ip', '9.9.9.9')::text, true);
$$;
create temp table tok (who text primary key, token text);
create function pg_temp.keep(p_who text, p_payload jsonb) returns void language sql as $$
  insert into tok values (p_who, p_payload ->> 'token') on conflict (who) do update set token = excluded.token;
$$;
create function pg_temp.t(p_who text) returns text language sql as $$ select token from tok where who = p_who $$;
create function pg_temp.presence_seconds(p_phone text) returns int language sql as $$
  select coalesce((select seconds from presence_days where phone = p_phone and day = _cairo_today()), 0)
$$;

select pg_temp.hdr(null);
select pg_temp.keep('a', register_account('أحمد', '01000000001', null, '1111', null));
select pg_temp.keep('b', register_account('بسمة', '01000000002', null, '2222', null));

select pg_temp.hdr(pg_temp.t('a'));
select set_my_birthday('01000000001', 14, 11);

-- One ping, both counters ----------------------------------------------------------
select is((activity_ping_v2('01000000001', 'device-aaaa-1111', 300, 60) -> 'presence' ->> 'seconds')::int, 300,
  '«ميلادي» gets the seconds «مستواك» accepted');
select is((select app_seconds from activity_days where phone = '01000000001' and day = _cairo_today()), 300,
  '«مستواك» counted them once');
select is((activity_ping_v2('01000000001', 'device-aaaa-1111', 300, 0) -> 'presence' ->> 'seconds')::int, 310,
  'never more than «مستواك» accepted (the time that really passed)');

-- No birthday: «مستواك» works, «ميلادي» just says so.
select pg_temp.hdr(pg_temp.t('b'));
select is(activity_ping_v2('01000000002', 'device-bbbb-2222', 120, 0) -> 'presence' ->> 'reason', 'no_birthday',
  'a member without a birthday is only counted for the level');
select is((activity_ping_v2('01000000002', 'device-bbbb-2222', 120, 0) ->> 'ok')::boolean, true,
  'and the level ping still works');

-- A refused device credits neither.
select is(activity_ping_v2('01000000002', 'device-aaaa-1111', 60, 0) -> 'presence' ->> 'reason', 'device',
  'another member on the same phone counts for neither');

-- Levels switched off: «ميلادي» keeps counting on its own rules.
insert into settings (key, value) values ('levels_enabled', '0'::jsonb)
  on conflict (key) do update set value = excluded.value;
select pg_temp.hdr(pg_temp.t('a'));
update presence_days set last_ping_at = now() - interval '2 minutes'
 where phone = '01000000001' and day = _cairo_today();
select is(activity_ping_v2('01000000001', 'device-aaaa-1111', 120, 0) ->> 'reason', 'disabled',
  'with levels off the level part says so');
select ok(pg_temp.presence_seconds('01000000001') > 310, 'but «ميلادي» still counts the time');

select throws_ok($$select activity_ping_v2('01000000002', 'device-cccc-3333', 60, 0)$$, null, null,
  'only for my own account');

select * from finish();
rollback;

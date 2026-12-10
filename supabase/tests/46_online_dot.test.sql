-- Green «online» dot: who is using the app now comes with the one time ping, and a member who
-- switches «أظهر إني أونلاين» off is neither shown nor sees others. Run with: supabase test db
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(7);

create function pg_temp.hdr(p_token text) returns void language sql as $$
  select set_config('request.headers',
                    json_build_object('x-fw-token', coalesce(p_token, ''), 'cf-connecting-ip', '9.9.9.9')::text, true);
$$;
create temp table tok (who text primary key, token text);
create function pg_temp.keep(p_who text, p_payload jsonb) returns void language sql as $$
  insert into tok values (p_who, p_payload ->> 'token') on conflict (who) do update set token = excluded.token;
$$;
create function pg_temp.t(p_who text) returns text language sql as $$ select token from tok where who = p_who $$;
create function pg_temp.id(p_phone text) returns text language sql as $$ select id::text from members where phone = p_phone $$;

select pg_temp.hdr(null);
select pg_temp.keep('a', register_account('أحمد', '01000000001', null, '1111', null));
select pg_temp.keep('b', register_account('بسمة', '01000000002', null, '2222', null));
select pg_temp.keep('c', register_account('كريم', '01000000003', null, '3333', null));

-- بسمة used the app a minute ago, كريم an hour ago.
insert into activity_days (phone, day, app_seconds, last_ping_at) values
  ('01000000002', _cairo_today(), 600, now() - interval '1 minute'),
  ('01000000003', _cairo_today(), 600, now() - interval '1 hour');

select pg_temp.hdr(pg_temp.t('a'));
create temp table p1 as select activity_ping_v2('01000000001', 'device-aaaa-1111', 120, 0) as j;
select ok((select j -> 'online' from p1) ? pg_temp.id('01000000002'), 'a member using the app now is online');
select ok((select j -> 'online' from p1) ? pg_temp.id('01000000001'), 'so am I, right after my ping');
select ok(not ((select j -> 'online' from p1) ? pg_temp.id('01000000003')), 'an hour ago is not online');

-- بسمة hides it: nobody sees her, and she sees nobody.
select pg_temp.hdr(pg_temp.t('b'));
select is(set_show_online('01000000002', false), false, 'the choice is saved');
select is(my_profile('01000000002') ->> 'show_online', 'false', 'and shows in the profile extras');
select is(jsonb_array_length(activity_ping_v2('01000000002', 'device-bbbb-2222', 120, 0) -> 'online'), 0,
  'a member who hides it sees nobody');
select pg_temp.hdr(pg_temp.t('a'));
update activity_days set last_ping_at = now() - interval '3 minutes' where phone = '01000000001';
select ok(not ((activity_ping_v2('01000000001', 'device-aaaa-1111', 120, 0) -> 'online') ? pg_temp.id('01000000002')),
  'and nobody sees her');

select * from finish();
rollback;

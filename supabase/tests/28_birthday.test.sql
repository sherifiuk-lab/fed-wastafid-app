-- «ميلادي» phase 1: the birthday is written once; presence is counted on the server;
-- the community numbers never show a group under 10. Run with: supabase test db
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(10);

create function pg_temp.hdr(p_token text) returns void language sql as $$
  select set_config('request.headers',
                    json_build_object('x-fw-token', coalesce(p_token, ''), 'cf-connecting-ip', '9.9.9.9')::text, true);
$$;
create temp table tok (who text primary key, token text);
create function pg_temp.keep(p_who text, p_payload jsonb) returns void language sql as $$
  insert into tok values (p_who, p_payload ->> 'token') on conflict (who) do update set token = excluded.token;
$$;
create function pg_temp.t(p_who text) returns text language sql as $$ select token from tok where who = p_who $$;
create function pg_temp.pts(p_phone text) returns int language sql as $$ select points from members where phone = p_phone $$;

select pg_temp.hdr(null);
select pg_temp.keep('a', register_account('أحمد', '01000000001', null, '1111', null));
select pg_temp.keep('b', register_account('بسمة', '01000000002', null, '2222', null));
update members set points = 0 where phone like '0100000000%';

-- The birthday ------------------------------------------------------------------
select pg_temp.hdr(pg_temp.t('a'));
select throws_like($$select set_my_birthday('01000000001', 31, 4)$$, '%مش صحيح%', 'a date that does not exist is refused');
select throws_like($$select set_my_birthday('01000000001', 29, 2, 1995)$$, '%مش صحيح%', '29 February needs a leap year when a year is given');
select is(set_my_birthday('01000000001', 14, 11) ->> 'awarded', '5', 'saving the birthday earns the points');
select is(pg_temp.pts('01000000001'), 5, 'and they are on the balance');
select throws_like($$select set_my_birthday('01000000001', 15, 11)$$, '%مبيتغيّرش%', 'the birthday never changes');

-- Presence ----------------------------------------------------------------------
select pg_temp.hdr(pg_temp.t('b'));
select is(presence_ping('01000000002', 60, 'device-aaaaaaaa') ->> 'reason', 'no_birthday',
  'no birthday, nothing is counted');
select pg_temp.hdr(pg_temp.t('a'));
select ok((presence_ping('01000000001', 300, 'device-aaaaaaaa') ->> 'seconds')::int <= 360,
  'a ping credits at most one batch');
select is(presence_ping('01000000001', 300, 'device-aaaaaaaa') ->> 'seconds', '310',
  'a second ping right after credits only the time that really passed');
update presence_days set seconds = 1790 where phone = '01000000001';
select is(presence_ping('01000000001', 300, 'device-aaaaaaaa') ->> 'newly', 'true',
  'reaching the daily minutes counts the day');

-- Community numbers --------------------------------------------------------------
select is(birthday_stats('01000000001') ->> 'my_date_count', null,
  'a date shared by fewer than 10 members is not shown');

select * from finish();
rollback;

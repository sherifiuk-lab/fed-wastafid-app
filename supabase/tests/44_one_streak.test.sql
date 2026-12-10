-- One streak: the daily check-in is the only days-in-a-row streak, with the monthly freeze;
-- «ميلادي» attendance no longer pays its own 7-day bonus. Run with: supabase test db
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(8);

create function pg_temp.hdr(p_token text) returns void language sql as $$
  select set_config('request.headers',
                    json_build_object('x-fw-token', coalesce(p_token, ''), 'cf-connecting-ip', '9.9.9.9')::text, true);
$$;
create temp table tok (who text primary key, token text);
create function pg_temp.keep(p_who text, p_payload jsonb) returns void language sql as $$
  insert into tok values (p_who, p_payload ->> 'token') on conflict (who) do update set token = excluded.token;
$$;
create function pg_temp.t(p_who text) returns text language sql as $$ select token from tok where who = p_who $$;

select pg_temp.hdr(null);
select pg_temp.keep('a', register_account('أحمد', '01000000001', null, '1111', null));
select pg_temp.keep('b', register_account('بسمة', '01000000002', null, '2222', null));
update members set points = 0 where phone like '0100000000%';

-- The freeze on the check-in ---------------------------------------------------------
select pg_temp.hdr(pg_temp.t('a'));
insert into daily_checkins (phone, day, streak) values ('01000000001', _cairo_today() - 2, 11);
create temp table c1 as select daily_checkin('01000000001') as j;
select is((select (j ->> 'streak')::int from c1), 12, 'one missed day does not break the streak');
select is((select (j ->> 'frozen')::boolean from c1), true, 'and the member is told the freeze was used');
select ok(exists (select 1 from streak_freezes where phone = '01000000001'), 'the month''s freeze is spent');

-- A second missed day the same month breaks it.
select pg_temp.hdr(pg_temp.t('b'));
insert into streak_freezes (phone, month, day)
values ('01000000002', date_trunc('month', (_cairo_today() - 1)::timestamp)::date, _cairo_today() - 1);
insert into daily_checkins (phone, day, streak) values ('01000000002', _cairo_today() - 2, 20);
select is((daily_checkin('01000000002') ->> 'streak')::int, 1, 'once the freeze is used, a missed day starts again');

-- «ميلادي» pays the day's point, not a second 7-day bonus ----------------------------
select pg_temp.hdr(pg_temp.t('a'));
select set_my_birthday('01000000001', 14, 11);
update members set points = 0 where phone = '01000000001';
insert into presence_days (phone, day, seconds, counted, streak)
values ('01000000001', _cairo_today() - 1, 1800, true, 6),
       ('01000000001', _cairo_today(), 1790, false, 0);
create temp table p1 as select presence_ping('01000000001', 300, 'device-aaaaaaaa') as j;
select is((select j ->> 'newly' from p1), 'true', 'the attendance day still counts');
select is((select (j ->> 'awarded')::int from p1), 1, 'the 7th attendance day pays its point, no extra bonus');
select is((select points from members where phone = '01000000001'), 1, 'and only that point is added');

-- The check-in still pays the one 7-day bonus.
delete from daily_checkins where phone = '01000000001';
insert into daily_checkins (phone, day, streak) values ('01000000001', _cairo_today() - 1, 6);
select is((daily_checkin('01000000001') ->> 'awarded')::int, 6, 'day 7 of the one streak adds the bonus (1 + 5)');

select * from finish();
rollback;

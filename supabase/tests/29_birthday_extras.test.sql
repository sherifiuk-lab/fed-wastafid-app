-- «ميلادي» extras: the birthday gift, friends who said yes, the governorate board, the reminder
-- and the admin numbers. Run with: supabase test db
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(16);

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
select pg_temp.keep('a', register_account('أحمد علي', '01000000001', null, '1111', null));
select pg_temp.keep('b', register_account('بسمة زكي', '01000000002', null, '2222', null));
update members set points = 0, governorate = 'القليوبية' where phone like '0100000000%';
update members set invited_by = 'أحمد (01000000001)' where phone = '01000000002';

-- The gift ----------------------------------------------------------------------
select pg_temp.hdr(pg_temp.t('a'));
select set_my_birthday('01000000001',
  extract(day from public._cairo_today())::int, extract(month from public._cairo_today())::int);
select is(claim_birthday_gift('01000000001') ->> 'reason', 'too_new',
  'a birthday saved today earns no gift yet');
update members set birthday_set_at = now() - interval '10 days' where phone = '01000000001';
select is(claim_birthday_gift('01000000001') ->> 'awarded', '10', 'on the birthday the gift is paid');
select is(pg_temp.pts('01000000001'), 15, 'with the 5 points of saving it, 15 in all');
select is(claim_birthday_gift('01000000001') ->> 'reason', 'already', 'once a year');

-- Friends -----------------------------------------------------------------------
select pg_temp.hdr(pg_temp.t('b'));
select set_my_birthday('01000000002',
  extract(day from public._cairo_today() + 3)::int, extract(month from public._cairo_today() + 3)::int);
select pg_temp.hdr(pg_temp.t('a'));
select is(jsonb_array_length(friends_birthdays('01000000001')), 0, 'a friend who did not say yes is not shown');
select pg_temp.hdr(pg_temp.t('b'));
select set_birthday_prefs('01000000002', true, null);
select pg_temp.hdr(pg_temp.t('a'));
select is(friends_birthdays('01000000001') -> 0 ->> 'days_left', '3', 'after saying yes the friend shows, 3 days away');

-- Governorate board ----------------------------------------------------------------
insert into presence_days (phone, day, seconds, counted, streak)
values ('01000000002', public._cairo_today(), 1800, true, 1);
select is(presence_leaderboard('01000000001') -> 'top' -> 0 ->> 'name', 'بسمة زكي', 'the board lists first and second names');

-- Reminder ---------------------------------------------------------------------------
select set_birthday_prefs('01000000001', null, true);
select is(send_presence_reminders(), 1, 'one reminder to a member who asked and has not counted today');
select is(send_presence_reminders(), 0, 'and never a second one the same day');

-- Admin numbers -----------------------------------------------------------------------
select throws_like($$select admin_birthday_stats()$$, '%صلاحية%', 'only admins see the numbers');
select is(my_birthday('01000000001') ->> 'reminder', 'true', 'the reminder choice is saved');

-- The switch -----------------------------------------------------------------------------
select is(my_birthday('01000000001') ->> 'enabled', 'true', 'the feature is on by default');
update public.settings set value = '0'::jsonb where key = 'birthday_enabled';
select is(my_birthday('01000000001') ->> 'enabled', 'false', 'the admin can switch it off');
select is(presence_ping('01000000001', 60, 'device-aaaaaaaa') ->> 'reason', 'disabled', 'nothing is counted while off');
select throws_like($$select set_my_birthday('01000000001', 1, 1)$$, '%متوقفة%', 'and no new birthday is taken');
select throws_like($$select admin_reset_birthday('01000000001')$$, '%صلاحية%', 'only admins clear a birthday');

select * from finish();
rollback;

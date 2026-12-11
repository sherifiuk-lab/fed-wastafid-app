-- «ميلادي» more: monthly challenge, cheers, wish, cake badge, morning greeting.
-- Run with: supabase test db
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

select pg_temp.hdr(null);
select pg_temp.keep('a', register_account('أحمد علي', '01000000001', null, '1111', null));
select pg_temp.keep('b', register_account('بسمة زكي', '01000000002', null, '2222', null));
update members set governorate = 'الفيوم' where phone like '0100000000%';
update settings set value = '1'::jsonb where key = 'monthly_challenge_days';

select pg_temp.hdr(pg_temp.t('a'));
select set_my_birthday('01000000001',
  extract(day from public._cairo_today())::int, extract(month from public._cairo_today())::int);

-- Counted two days ago, missed yesterday: the freeze now belongs to the one streak (the daily
-- check-in, see 44_one_streak), so «ميلادي»'s own record of days in a row starts again.
insert into presence_days (phone, day, seconds, counted, streak)
values ('01000000001', public._cairo_today() - 2, 1800, true, 4),
       ('01000000001', public._cairo_today(), 1790, false, 0);
create temp table ping as select presence_ping('01000000001', 300, 'device-aaaaaaaa') as j;
select is((select j ->> 'streak' from ping), '1', '«ميلادي» no longer uses the freeze');
select is((select j ->> 'challenge' from ping), 'true', 'reaching the month target pays the challenge');

-- Cheers -------------------------------------------------------------------------
select pg_temp.hdr(pg_temp.t('b'));
select is(cheer_birthdays('01000000002') ->> 'cheers', '1', 'a cheer is counted');
select is(cheer_birthdays('01000000002') ->> 'cheers', '1', 'once a day per member');

-- Wish ---------------------------------------------------------------------------
select pg_temp.hdr(pg_temp.t('a'));
select throws_like($$select set_birthday_wish('01000000001', 'كلمني 01012345678')$$, '%أرقام%',
  'no phone numbers in a wish');
select is(set_birthday_wish('01000000001', '  موبايل   جديد ') ->> 'wish', 'موبايل جديد', 'the wish is tidied');

-- Cake badge ---------------------------------------------------------------------
select set_birthday_prefs_v2('01000000001', null, null, true);
select is(presence_leaderboard_v2('01000000001') -> 'top' -> 0 ->> 'birthday', 'true',
  'the cake shows on the birthday of a member who switched it on');

-- Morning greeting -----------------------------------------------------------------
select is(send_birthday_greetings(), 1, 'a greeting on the birthday');
select is(send_birthday_greetings(), 0, 'once a year');

select * from finish();
rollback;

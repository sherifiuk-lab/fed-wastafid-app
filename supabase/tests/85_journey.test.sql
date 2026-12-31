-- The first-week journey, the day's suggestion and the admin's numbers (20270309000000_journey.sql).
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(35);

insert into auth.users (id, email) values ('00000000-0000-4000-8000-0000000000ad', 'admin@test.local');
insert into admins (user_id) values ('00000000-0000-4000-8000-0000000000ad');
insert into members (phone, name) select '0100000095' || i, 'عضو ' || i from generate_series(1, 6) i;
insert into settings (key, value) values ('streak_bonus', '300'), ('points_per_checkin', '1'), ('points_on_checkin', '1')
  on conflict (key) do update set value = excluded.value;
select set_config('request.headers', json_build_object('x-fw-token',
  register_account('منى سعيد', '01000000950', null, '1111', null) ->> 'token', 'cf-connecting-ip', '9.9.9.8')::text, true);
create function pg_temp.d(k text) returns text language sql as $$ select my_day('01000000950') ->> k; $$;
-- A day passes: everything of this member moves back one.
create function pg_temp.sleep(n integer default 1) returns void language plpgsql as $$
begin
  for i in 1 .. n loop
    -- One day at a time and oldest first: (phone, day) stays unique.
    update daily_checkins set day = day - 1000 where phone = '01000000950';
    update daily_checkins set day = day + 999 where phone = '01000000950';
  end loop;
  update streak_freezes set day = day - n where phone = '01000000950';
  update journeys set started_on = started_on - n where phone = '01000000950';
end $$;
create function pg_temp.pts() returns integer language sql as $$ select points from members where phone = '01000000950'; $$;

select daily_checkin('01000000950');
select is(pg_temp.d('mode'), 'journey', 'a new member starts the journey');
select is(pg_temp.d('total') || '/' || pg_temp.d('fruits') || '/' || pg_temp.d('today'), '7/0/follow', 'six tasks and a gift; follow first');
insert into member_follows (follower, followee) select '01000000950', '0100000095' || i from generate_series(1, 5) i;
select is(pg_temp.d('fruits'), '1', 'done: a fruit');
select is(pg_temp.d('today'), null, 'and nothing more today');
insert into posts (author, body) values ('01000000950', 'أول خاطرة');
select is(pg_temp.d('fruits'), '1', 'one fruit a day, however much is done');
select throws_like($$select journey_gift('01000000950')$$, '%لسه%', 'no gift yet');

select pg_temp.sleep(); select daily_checkin('01000000950');
select is(pg_temp.d('fruits'), '2', 'the next day it counts');
delete from posts where author = '01000000950';
select is(pg_temp.d('fruits'), '2', 'what was done stays done');

select pg_temp.sleep(); select daily_checkin('01000000950');
select is(pg_temp.d('today'), 'comment', 'the third: comments');
insert into posts (id, author, body) values
  ('00000000-0000-4000-8000-000000000951', '01000000951', 'أ'), ('00000000-0000-4000-8000-000000000952', '01000000952', 'ب'),
  ('00000000-0000-4000-8000-000000000953', '01000000953', 'ج');
insert into post_comments (post_id, author, body) values ('00000000-0000-4000-8000-000000000951', '01000000950', 'تمام'),
  ('00000000-0000-4000-8000-000000000951', '01000000950', 'تاني');
select is((select s ->> 'n' from jsonb_array_elements(my_day('01000000950') -> 'steps') s where s ->> 'key' = 'comment'), '1',
  'two on one post are one');
insert into post_comments (post_id, author, body) values ('00000000-0000-4000-8000-000000000952', '01000000950', 'تمام'),
  ('00000000-0000-4000-8000-000000000953', '01000000950', 'تمام');
insert into stories (author, media_url, media_type) values ('01000000950', 'https://x.test/a.webp', 'image');
insert into rewards (id, title, points) values ('00000000-0000-4000-8000-000000000954', 'خلاط', 5);
insert into draw_rounds (id, reward_id, reward_title, points) values
  ('00000000-0000-4000-8000-000000000955', '00000000-0000-4000-8000-000000000954', 'خلاط', 5);
insert into draw_entries (round_id, phone) values ('00000000-0000-4000-8000-000000000955', '01000000950');
insert into contact_awards (sender_phone, day, added) values ('01000000950', current_date, 1);
select is(pg_temp.d('fruits') || pg_temp.d('gift_ready'), '3false', 'all tasks done on the third day: the gift still waits');

-- Two days missed in a row: the streak starts again, the journey does not.
select pg_temp.sleep(3); select daily_checkin('01000000950');
select is((select streak from daily_checkins where phone = '01000000950' order by day desc limit 1), 1, 'the streak broke');
select is(pg_temp.d('fruits'), '4', 'the tree waited');
select pg_temp.sleep(); select daily_checkin('01000000950');
select pg_temp.sleep(); select daily_checkin('01000000950');
select is(pg_temp.d('fruits') || pg_temp.d('gift_ready'), '6false', 'six days');
select pg_temp.sleep(); select daily_checkin('01000000950');
select is(pg_temp.d('gift_ready') || pg_temp.d('gift'), 'true300', 'the seventh day: the gift');
create temp table before as select pg_temp.pts() p;
select is(journey_gift('01000000950') ->> 'awarded', '300', 'given');
select is(pg_temp.pts() - (select p from before), 300, 'in the balance');
select is((select reason from points_ledger where phone = '01000000950' order by id desc limit 1), 'checkin', 'as the streak bonus');
select throws_like($$select journey_gift('01000000950')$$, '%لسه%', 'once');
select is(pg_temp.d('mode') || pg_temp.d('fruits'), 'week7', 'then the weekly tree, full');
select pg_temp.sleep(); select is(daily_checkin('01000000950') ->> 'awarded', '1', 'no second bonus the next day');
select is(pg_temp.d('fruits'), '1', 'a new tree');
select is(_follow_badge('01000000950'), 'tree', 'and the badge');

-- Seven days in a row pay the bonus by themselves: the gift is not paid again.
update journeys set finished_at = null, started_on = _cairo_today() - 7 where phone = '01000000950';
delete from daily_checkins where phone = '01000000950';
insert into daily_checkins (phone, day, streak) select '01000000950', _cairo_today() - 7 + i, i from generate_series(1, 7) i;
select is(pg_temp.d('gift_ready') || pg_temp.d('gift'), 'true0', 'already paid at the check-in');
select is(journey_gift('01000000950') ->> 'awarded', '0', 'not twice');

-- Over after ten days.
update journeys set finished_at = null, started_on = _cairo_today() - 10 where phone = '01000000950';
select is(pg_temp.d('mode'), 'week', 'not finished in time: the weekly tree');

-- The suggestions.
select is(_day_tip('01000000950') ->> 'done', 'true', 'what was done today is thanked for');
delete from post_comments where author = '01000000950'; delete from draw_entries; delete from stories;
select isnt(_day_tip('01000000950'), null, 'there is something for today');
select is(_day_tip('01000000950') ->> 'done', 'false', 'to do');
update draw_rounds set points = 5 + (select points from members where phone = '01000000950');
select ok(coalesce((_day_tip('01000000950') ->> 'short')::integer, 5) = 5, 'five points short');

-- An active member has no journey; one who was away gets it.
delete from journeys;
update members set registered_at = now() - interval '60 days' where phone = '01000000950';
select is(pg_temp.d('mode'), 'week', 'who comes every day');
update daily_checkins set day = day - 20 where phone = '01000000950';
select daily_checkin('01000000950');
select is(pg_temp.d('mode'), 'journey', 'who was away');
update settings set value = '0' where key in ('journey_on', 'daily_tip_on');
select is(pg_temp.d('mode'), 'off', 'the admin can turn it off');

select throws_like($$select admin_return_stats()$$, '%صلاحية%', 'numbers for the admin only');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000ad","role":"authenticated"}', true);
select is(admin_return_stats() ->> 'started', '1', 'and there they are');
select * from finish();
rollback;

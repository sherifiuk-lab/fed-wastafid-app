-- What rings the phone, the day's limit and the day's message (20270310000000_push_everyone.sql).
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(45);
-- Whatever the hour these run at.
update settings set value = '0'::jsonb where key = 'push_quiet_default';

insert into auth.users (id, email) values ('00000000-0000-4000-8000-0000000000ad', 'admin@test.local');
insert into admins (user_id) values ('00000000-0000-4000-8000-0000000000ad');
select set_config('request.headers', json_build_object('x-fw-token',
  register_account('منى سعيد', '01000000960', null, '1111', null) ->> 'token', 'cf-connecting-ip', '9.9.9.7')::text, true);
delete from user_notifications;
create function pg_temp.say(d jsonb, k text default 'system', p boolean default true) returns boolean language sql volatile as $$
  insert into user_notifications (phone, kind, title, data, push) values ('01000000960', k, 'x', d, p) returning push; $$;

select is(_push_class('draw_win', '{}'), 'always', 'a win');
select is(_push_class('system', '{"wallet": true}'), 'always', 'money');
select is(_push_class('system', '{"route": "/notifications"}'), 'always', 'the admin''s message');
select is(_push_class('system', '{"post": "x"}'), 'always', 'my post was removed');
select is(_push_class('system', '{"live_plan": "x", "live": "y"}'), 'always', '«فكّرني»');
select is(_push_class('system', '{"post": "x", "comment": "y"}'), 'now', 'a reply');
select is(_push_class('system', '{"live": "x"}'), 'now', 'a broadcast');
select is(_push_class('draw_result', '{}'), 'now', 'a result');
select is(_push_class('system', '{"post": "x", "reactions": true}'), 'digest', 'a like');
select is(_push_class('system', '{"follow": "x"}'), 'digest', 'a follower');
select is(_push_class('system', '{"question": "x"}'), 'digest', 'the question');
select is(_push_class('ad_new', '{}'), 'digest', 'an ad');
select is(_push_class('draw_join', '{}'), 'none', 'my own doing');

select ok(not pg_temp.say('{"follow": "x"}'), 'a follower does not ring, whoever asked for it');
select ok(pg_temp.say('{"comment": "1"}', p => false), 'a reply rings');
select ok(pg_temp.say('{"comment": "2"}'), 'two');
select ok(pg_temp.say('{"comment": "3"}'), 'three');
select ok(not pg_temp.say('{"comment": "4"}'), 'the fourth stays in the bell');
select ok(pg_temp.say('{}', 'draw_win'), 'a win still rings');
update settings set value = '0' where key = 'push_daily_max';
select ok(pg_temp.say('{"comment": "5"}'), 'no limit');
update settings set value = '3' where key = 'push_daily_max';
update user_notifications set created_at = created_at - interval '1 day';
select ok(pg_temp.say('{"comment": "6"}'), 'a new day');
select set_notification_prefs('01000000960', array['live'], false, 1380, 480);
select ok(not pg_temp.say('{"live": "x"}'), '«البث المباشر» off');
select set_notification_prefs('01000000960', '{}', false, 1380, 480);

-- The day's message.
create function pg_temp.at(h integer) returns timestamptz language sql as
  $$ select (_cairo_today() + make_interval(hours => h)) at time zone 'Africa/Cairo'; $$;
-- The last visit was g days ago, in a streak of s.
create function pg_temp.came(g integer, s integer default 1) returns void language sql as $$
  delete from daily_checkins where phone = '01000000960';
  insert into daily_checkins (phone, day, streak) values ('01000000960', _cairo_today() - g, s);
  delete from user_notifications where data ? 'digest'; $$;
create function pg_temp.got() returns text language sql as
  $$ select title || ' | ' || body from user_notifications where data ? 'digest'; $$;
delete from user_notifications; delete from posts;
select pg_temp.came(1);
select is(send_daily_push(pg_temp.at(19)), 0, 'no device: nothing');
select register_push_token('01000000960', '{"endpoint": "https://fcm.googleapis.com/fcm/send/x"}', 'web');
select is(send_daily_push(pg_temp.at(12)), 0, 'not its hour');
select is(send_daily_push(pg_temp.at(19)), 0, 'nothing to tell: nothing');
select pg_temp.say('{"follow": "a"}'); select pg_temp.say('{"follow": "b"}'); select pg_temp.say('{"follow": "c"}');
select pg_temp.say('{}', 'ad_new');
select is(send_daily_push(pg_temp.at(19)), 1, 'its hour');
select is(pg_temp.got(), 'فاتك النهارده يا منى | 3 متابعين جداد، إعلان جديد', 'what was missed, in one line');
select is(send_daily_push(pg_temp.at(19)), 0, 'once a day');
select is((my_notifications('01000000960') ->> 'unread') || '/' || jsonb_array_length(my_notifications('01000000960') -> 'items'),
  '4/4', 'it is not one more thing in the bell');

delete from daily_pushes; select pg_temp.came(0);
select is(send_daily_push(pg_temp.at(19)), 0, 'opened today: nothing');
select pg_temp.came(1, 4); select send_daily_push(pg_temp.at(19));
select ok(pg_temp.got() like 'حافظ على 4 أيام ورا بعض%', 'a streak');
delete from daily_pushes; select pg_temp.came(2);
insert into journeys (phone, started_on) values ('01000000960', _cairo_today() - 3);
select send_daily_push(pg_temp.at(19));
select ok(pg_temp.got() like 'شجرتك مستنياك يا منى%', 'the first week');

-- Away.
delete from daily_pushes; select pg_temp.came(3); select send_daily_push(pg_temp.at(19));
select ok(pg_temp.got() like 'وحشتنا يا منى%', 'three days away');
update daily_pushes set day = day - 1; select pg_temp.came(4);
select is(send_daily_push(pg_temp.at(19)), 0, 'once');
update daily_pushes set day = day - 6; select pg_temp.came(10);
select is(send_daily_push(pg_temp.at(19)), 1, 'and once more after ten');
update daily_pushes set day = day - 1; select pg_temp.came(11);
select is(send_daily_push(pg_temp.at(19)), 0, 'then silence');
delete from daily_pushes; select pg_temp.came(40);
select is(send_daily_push(pg_temp.at(19)), 1, 'away since long before');
update daily_pushes set day = day - 1; select pg_temp.came(41);
select is(send_daily_push(pg_temp.at(19)), 0, 'not two days running');
delete from daily_pushes; select set_notification_prefs('01000000960', array['digest'], false, 1380, 480);
select is(send_daily_push(pg_temp.at(19)), 0, 'turned off by the member');

-- Opened, the key and the admin.
insert into user_notifications (phone, kind, title, data, pushed_at)
values ('01000000960', 'system', 'د', '{"digest": "digest"}', now());
select push_opened('01000000960', id) from user_notifications where title = 'د';
select throws_like($$select admin_push_stats()$$, '%صلاحية%', 'numbers for the admin only');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000ad","role":"authenticated"}', true);
select is(admin_push_stats() #>> '{week,digest_opened}', '1', 'an opened one is counted');
select is(web_push_key(), null, 'no key yet');
insert into settings (key, value) values ('web_push_key', to_jsonb(repeat('B', 87)));
select is(web_push_key(), repeat('B', 87), 'the key browsers ask with');

delete from member_notification_prefs;
update settings set value = '1'::jsonb where key = 'push_quiet_default';
select is(my_notification_prefs('01000000960') ->> 'quiet_on', 'true', 'nights are quiet unless chosen otherwise');
select set_notification_prefs('01000000960', '{}', false, 1380, 480);
select is(my_notification_prefs('01000000960') ->> 'quiet_on', 'false', 'and the choice stays');
select * from finish();
rollback;

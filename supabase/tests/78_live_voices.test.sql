-- Voices, top fans and points in a broadcast (20270302000000_live_voices.sql).
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(32);

create function pg_temp.as_(p_who text) returns void language plpgsql as $$
begin
  perform set_config('request.headers', json_build_object(
    'x-fw-token', coalesce((select token from tok where who = p_who), ''), 'cf-connecting-ip', '9.9.9.7')::text, true);
end $$;
create temp table tok (who text primary key, token text);
select pg_temp.as_('');
insert into tok select 'h', register_account('متجر النور', '01000000781', null, '1111', null) ->> 'token';
insert into tok select 'a', register_account('منى علي', '01000000782', null, '2222', null) ->> 'token';
insert into tok select 'b', register_account('كريم سعد', '01000000783', null, '3333', null) ->> 'token';
insert into tok select 'c', register_account('هالة عمر', '01000000784', null, '4444', null) ->> 'token';
update members set can_advertise = true where phone = '01000000781';
update settings set value = '1'::jsonb where key in ('live_on', 'points_per_live_like', 'points_per_live_watch');
update settings set value = '20'::jsonb where key = 'live_taps_per_point';
update settings set value = '10'::jsonb where key = 'live_watch_minutes';
update settings set value = '3'::jsonb where key = 'live_daily_points_cap';
create function pg_temp.pts(p text) returns integer language sql as $$ select points from members where phone = p $$;
create function pg_temp.mid(p text) returns uuid language sql as $$ select id from members where phone = p $$;
create function pg_temp.speak(p text, s uuid, x text) returns void language plpgsql as $$
declare k uuid := live_speak_ticket(p, s);
begin
  perform claim_live_ticket(k);
  perform live_spoke(k, x);
end $$;

select pg_temp.as_('h');
create temp table s as select (live_start('01000000781', 'عروض') ->> 'id')::uuid as id;
update live_streams set status = 'live', started_at = now(), sfu_session = 'host-session' where id = (select id from s);
select pg_temp.as_('a'); select live_join('01000000782', (select id from s)) is not null;
select pg_temp.as_('b'); select live_join('01000000783', (select id from s)) is not null;
select pg_temp.as_('c'); select live_join('01000000784', (select id from s)) is not null;

-- Taps: ranked, and paid in portions.
create temp table before as select phone, points from members where phone like '0100000078_';
select pg_temp.as_('a');
select live_react('01000000782', (select id from s), 'heart', 15);
select is(pg_temp.pts('01000000782') - (select points from before where phone = '01000000782'), 0, 'less than a portion pays nothing');
select live_react('01000000782', (select id from s), 'heart', 15);
select is((select taps from live_viewers where phone = '01000000782'), 15, 'taps sent too soon do not count');
update live_viewers set reacted_at = null;
select live_react('01000000782', (select id from s), 'heart', 500);
select is((select taps from live_viewers where phone = '01000000782'), 35, 'at most 20 a time');
select is(pg_temp.pts('01000000782') - (select points from before where phone = '01000000782'), 1, 'a whole portion pays');
select is((select reason from points_ledger where phone = '01000000782' order by id desc limit 1), 'live_like', 'under its own name');
select pg_temp.as_('b');
select live_react('01000000783', (select id from s), 'fire', 5);
select is(live_state('01000000783', (select id from s)) -> 'fans' -> 0 ->> 'name', 'منى علي', 'the one who tapped most is first');
select is(live_fans('01000000783', (select id from s)) -> 'fans' -> 1 ->> 'mine', 'true', 'and I see where I am');
select is(live_state('01000000783', (select id from s)) -> 'mine' ->> 'taps', '5', 'with my own count');

-- Watching.
select pg_temp.as_('a');
update live_viewers set seconds = 60 * 10 where phone = '01000000782';
select is(live_state('01000000782', (select id from s)) -> 'mine' ->> 'points', '2', 'ten minutes pay too');
select is(live_state('01000000782', (select id from s)) -> 'mine' ->> 'points', '2', 'once');
update live_viewers set seconds = 60 * 100 where phone = '01000000782';
select is(live_state('01000000782', (select id from s)) -> 'mine' ->> 'points', '3', 'up to the limit of the day');
select is(live_fans('01000000782', (select id from s)) ->> 'today', '3', 'which counts taps and watching together');
select is(_convertible_points('01000000782'), 3, 'they convert like the other earned points');
insert into settings (key, value) values ('points_on_live_watch', '0'::jsonb);
select pg_temp.as_('b');
update live_viewers set seconds = 60 * 20 where phone = '01000000783';
select is(live_state('01000000783', (select id from s)) -> 'mine' ->> 'points', '0', 'a source that is off pays nothing');
select is((select count(*)::int from jsonb_array_elements(points_sources()) x where x ->> 'key' like 'live\_%'), 2, 'the admin has both');

-- Asked by the viewer.
select throws_ok($$select live_speak_ticket('01000000783', (select id from s))$$, 'P0001', null, 'no microphone unasked');
select live_speak_ask('01000000783', (select id from s), true);
select throws_ok($$select live_speak_host('01000000783', (select id from s), pg_temp.mid('01000000783'), true)$$,
  'P0001', null, 'nobody lets themselves in');
select throws_ok($$select live_speak_list('01000000783', (select id from s))$$, 'P0001', null, 'the list is the host''s');
select pg_temp.as_('h');
select is(live_state('01000000781', (select id from s)) ->> 'asks', '1', 'the host sees the request');
select is(live_speak_list('01000000781', (select id from s)) -> 0 ->> 'name', 'كريم سعد', 'first in the list');
select live_speak_host('01000000781', (select id from s), pg_temp.mid('01000000783'), true);
select pg_temp.as_('b');
select is(live_state('01000000783', (select id from s)) ->> 'speak', 'allowed', 'the viewer hears yes');
select throws_ok($$select live_hear_ticket('01000000782', (select id from s), pg_temp.mid('01000000783'))$$,
  null, null, 'no ticket in somebody else''s name');
select pg_temp.speak('01000000783', (select id from s), 'voice-of-b');
select is(live_state('01000000783', (select id from s)) -> 'speakers' -> 0 ->> 'mine', 'true', 'and talks');

-- Invited by the host.
select pg_temp.as_('h');
select live_speak_host('01000000781', (select id from s), pg_temp.mid('01000000782'), true);
select is(claim_live_ticket(live_hear_ticket('01000000781', (select id from s), pg_temp.mid('01000000783'))) ->> 'session',
  'voice-of-b', 'the host hears the speaker');
select pg_temp.as_('a');
select is(live_state('01000000782', (select id from s)) ->> 'speak', 'invited', 'an invitation is not a microphone');
select is(jsonb_array_length(live_state('01000000782', (select id from s)) -> 'speakers'), 1, 'until it is accepted');
select pg_temp.speak('01000000782', (select id from s), 'voice-of-a');
select pg_temp.as_('h');
select throws_ok($$select live_speak_host('01000000781', (select id from s), pg_temp.mid('01000000784'), true)$$,
  'P0001', null, 'two at most');

-- Out.
select live_speak_host('01000000781', (select id from s), pg_temp.mid('01000000783'), false);
select is(jsonb_array_length(live_state('01000000781', (select id from s)) -> 'speakers'), 1, 'the host takes one off');
select throws_ok($$select live_hear_ticket('01000000781', (select id from s), pg_temp.mid('01000000783'))$$,
  'P0001', null, 'who is not heard any more');
select live_kick('01000000781', (select id from s), pg_temp.mid('01000000782'));
select is(live_state('01000000781', (select id from s)) -> 'speakers', '[]'::jsonb, 'and a kicked one is silent');
select pg_temp.as_('b');
select throws_ok($$select live_speak_ask('01000000783', (select id from s), true)$$, 'P0001', null, 'not again at once');
update settings set value = '0'::jsonb where key = 'live_speakers';
update live_speakers set updated_at = now() - interval '1 hour';
select throws_ok($$select live_speak_ask('01000000783', (select id from s), true)$$, 'P0001', null, 'nor while it is off');

select * from finish();
rollback;

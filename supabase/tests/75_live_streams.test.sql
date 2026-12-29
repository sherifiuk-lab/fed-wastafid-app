-- «البث المباشر» (20270227000000_live_streams.sql).
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(34);

create function pg_temp.as_(p_who text) returns void language plpgsql as $$
begin
  perform set_config('request.headers', json_build_object(
    'x-fw-token', coalesce((select token from tok where who = p_who), ''), 'cf-connecting-ip', '9.9.9.8')::text, true);
end $$;
create temp table tok (who text primary key, token text);
create temp table v (k text primary key, val text);
select pg_temp.as_('');
insert into tok select 'h', register_account('متجر النور', '01000000751', null, '1111', null) ->> 'token';
insert into tok select 'a', register_account('منى', '01000000752', null, '2222', null) ->> 'token';
insert into tok select 'b', register_account('كريم', '01000000753', null, '3333', null) ->> 'token';
update members set can_advertise = true where phone = '01000000751';

select pg_temp.as_('h');
select is(live_now('01000000751') ->> 'can_host', 'false', 'off until the owner turns it on');
select throws_ok($$select live_start('01000000751', 'x')$$, 'P0001', null, 'so nobody starts one');
update settings set value = '1'::jsonb where key = 'live_on';
select is(live_now('01000000751') ->> 'can_host', 'true', 'an advertiser may');
select pg_temp.as_('a');
select is(live_now('01000000752') ->> 'can_host', 'false', 'a plain member may not');
select throws_ok($$select live_start('01000000752', 'x')$$, 'P0001', null, 'nor by calling it');
select throws_ok($$select live_start('01000000751', 'x')$$, '28000', null, 'nor in the name of another');

select pg_temp.as_('h');
insert into v select 'start', live_start('01000000751', '  عروض   النهارده ')::text;
insert into v select 'id', (select val::jsonb ->> 'id' from v where k = 'start');
insert into v select 'ticket', (select val::jsonb ->> 'ticket' from v where k = 'start');
create function pg_temp.id() returns uuid language sql as $$ select val::uuid from v where k = 'id' $$;
create function pg_temp.ticket() returns uuid language sql as $$ select val::uuid from v where k = 'ticket' $$;
select is((select title from live_streams where id = pg_temp.id()), 'عروض النهارده', 'the title is tidied');
select pg_temp.as_('a');
select is(live_now('01000000752') -> 'streams', '[]'::jsonb, 'not listed before the video is up');
select throws_ok($$select live_join('01000000752', pg_temp.id())$$, 'P0001', null, 'nor joined');
select throws_ok($$select live_published(pg_temp.ticket(), 'session-0001', '["0","1"]')$$, 'P0001', null,
  'publishing needs a claimed ticket');
select is(claim_live_ticket(pg_temp.ticket()) ->> 'kind', 'host', 'the ticket works');
select throws_ok($$select claim_live_ticket(pg_temp.ticket())$$, 'P0001', null, 'once');
select lives_ok($$select live_published(pg_temp.ticket(), 'session-0001', '["0","1"]')$$, 'live');
select throws_ok($$select live_published(pg_temp.ticket(), 'session-0002', '["0"]')$$, 'P0001', null, 'once too');
select is(live_now('01000000752') -> 'streams' -> 0 -> 'host' ->> 'name', 'متجر النور', 'listed for members');

update v set val = (live_join('01000000752', pg_temp.id()) ->> 'ticket') where k = 'ticket';
select is(claim_live_ticket(pg_temp.ticket()), '{"kind": "watch", "mids": ["0", "1"], "session": "session-0001"}'::jsonb,
  'a viewer''s ticket names the host''s video');
update live_viewers set last_at = now() - interval '10 seconds';
select is(live_state('01000000752', pg_temp.id()) ->> 'viewers', '1', 'one viewer');
select is((select seconds from live_viewers), 10, 'the time watched is counted');

select live_comment('01000000752', pg_temp.id(), 'منورين');
select throws_ok($$select live_comment('01000000752', pg_temp.id(), 'تاني')$$, 'P0001', null, 'not a flood');
select pg_temp.as_('h');
select is(live_state('01000000751', pg_temp.id()) -> 'comments' -> 0 ->> 'body', 'منورين', 'the host reads it');

update settings set value = '1'::jsonb where key = 'live_viewers';
select pg_temp.as_('b');
select throws_ok($$select live_join('01000000753', pg_temp.id())$$, 'P0001', 'البث كامل العدد، جرّب بعد شوية', 'full');
update settings set value = '100'::jsonb where key = 'live_viewers';
select throws_ok($$select live_comment('01000000753', pg_temp.id(), 'هاي')$$, 'P0001', null, 'comments are for viewers');
select throws_ok($$select live_kick('01000000753', pg_temp.id(), (select id from members where phone = '01000000752'))$$,
  'P0001', null, 'only the host puts someone out');
insert into member_blocks (blocker, blocked) values ('01000000751', '01000000753');
select is(live_now('01000000753') -> 'streams', '[]'::jsonb, 'not for someone the host blocked');

select pg_temp.as_('h');
select live_kick('01000000751', pg_temp.id(), (select id from members where phone = '01000000752'));
select is(live_state('01000000751', pg_temp.id()) -> 'comments', '[]'::jsonb, 'out, comments and all');
select pg_temp.as_('a');
select is(live_state('01000000752', pg_temp.id()) ->> 'status', 'kicked', 'and told so');
select throws_ok($$select live_join('01000000752', pg_temp.id())$$, 'P0001', null, 'and not back in');

update settings set value = '0'::jsonb where key = 'live_month_minutes';
update live_viewers set kicked = false;
select throws_ok($$select live_join('01000000752', pg_temp.id())$$, 'P0001', 'رصيد البث بتاع الشهر ده خلص',
  'nobody joins past the month''s allowance');
update settings set value = '100000'::jsonb where key = 'live_month_minutes';

update live_streams set started_at = now() - interval '61 minutes';
select is(live_state('01000000752', pg_temp.id()) ->> 'ended_by', 'limit', 'an hour at most');
update live_streams set status = 'live', started_at = now(), last_seen_at = now() - interval '2 minutes';
select is(live_state('01000000752', pg_temp.id()) ->> 'ended_by', 'lost', 'ends when the host is gone');
select throws_ok($$select admin_live_stop(pg_temp.id())$$, '42501', null, 'the admin''s stop is the admin''s');
update live_streams set status = 'live', last_seen_at = now(), ended_by = null;
select pg_temp.as_('h');
select live_end('01000000751', pg_temp.id());
select is((select ended_by from live_streams), 'host', 'the host ends it');
select ok(not has_function_privilege('anon', 'public.admin_live()', 'execute'), 'admin only');
delete from members where phone = '01000000751';
select is((select count(*)::int from live_comments), 0, 'gone with the account');

select * from finish();
rollback;

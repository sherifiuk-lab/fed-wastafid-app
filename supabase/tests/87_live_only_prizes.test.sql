-- Prizes joined only from inside a broadcast (20270311000000_live_only_prizes.sql).
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(25);

create function pg_temp.as_(p_who text) returns void language plpgsql as $$
begin
  perform set_config('request.headers', json_build_object(
    'x-fw-token', coalesce((select token from tok where who = p_who), ''), 'cf-connecting-ip', '9.9.9.6')::text, true);
end $$;
create temp table tok (who text primary key, token text);
select pg_temp.as_('');
insert into tok select 'h', register_account('متجر النور', '01000000871', null, '1111', null) ->> 'token';
insert into tok select 'a', register_account('منى علي', '01000000872', null, '2222', null) ->> 'token';
insert into tok select 'b', register_account('كريم سعد', '01000000873', null, '3333', null) ->> 'token';
update members set can_advertise = true, can_create_rewards = true where phone = '01000000871';
update members set points = 100 where phone in ('01000000872', '01000000873');
update settings set value = '1'::jsonb where key = 'live_on';
insert into settings (key, value) values ('member_content_needs_approval', 'false') on conflict (key) do update set value = excluded.value;

-- The advertiser's choice reaches the prize.
create function pg_temp.new_(p_title text, p_live boolean) returns jsonb language sql as $$
  select member_submit_reward_v3('01000000871', p_title, '', 10, 5, 1, 30, true, 'C1', '', '', null, p_live) $$;
create function pg_temp.edit_(p_id text, p_live boolean) returns jsonb language sql as $$
  select member_edit_reward_v2('01000000871', p_id::uuid, 'خلاط', '', 10, 5, 1, 30, 'C1', '', '', null, p_live) $$;
create function pg_temp.lo(p_title text) returns boolean language sql as $$
  select live_only from rewards where title = p_title $$;
select pg_temp.as_('h');
create temp table req as select pg_temp.new_('خلاط', true) as r;
create temp table w as select id from rewards where title = 'خلاط';
select is(pg_temp.lo('خلاط'), true, 'published at once: only in the broadcast');
select pg_temp.new_('مروحة', false);
select is(pg_temp.lo('مروحة'), false, 'general');
select pg_temp.new_('مكواة', null);
select is(pg_temp.lo('مكواة'), false, 'no choice is general');
select member_submit_reward_v2('01000000871', 'قديمة', '', 10, 5, 1, 30, true, 'C1', '', '', null);
select is(pg_temp.lo('قديمة'), false, 'as from an app before this');
select is((select x ->> 'live_only' from jsonb_array_elements(my_reward_requests_v2('01000000871')) x
            where x ->> 'title' = 'خلاط'), 'true', 'the owner sees it');
select pg_temp.edit_((select r ->> 'id' from req), false);
select is(pg_temp.lo('خلاط'), false, 'changed');
select pg_temp.edit_((select r ->> 'id' from req), true);
select is(pg_temp.lo('خلاط'), true, 'and back');

-- Waiting for the admin.
update settings set value = 'true' where key = 'member_content_needs_approval';
create temp table wait as select pg_temp.new_('غلاية', true) as r;
select is((select live_only from reward_requests where title = 'غلاية'), true, 'the request holds it');
select _approve_reward_request((select (r ->> 'id')::uuid from wait));
select is(pg_temp.lo('غلاية'), true, 'and the approval carries it');
select pg_temp.edit_((select r ->> 'id' from req), false);
select is(pg_temp.lo('خلاط'), true, 'an edit changes nothing before its approval');
select _approve_reward_request((select (r ->> 'id')::uuid from req));
select is(pg_temp.lo('خلاط'), false, 'then it does');
update rewards set live_only = true where id = (select id from w);

-- Somebody else's.
select pg_temp.as_('a');
select throws_ok($$select member_edit_reward_v2('01000000872', (select (r ->> 'id')::uuid from req), 'خلاط', '', 10, 5, 1, 30, '', '', '', null, true)$$,
  'P0001', null, 'only the owner edits');

-- Joining.
create function pg_temp.join_(p text) returns text language sql as $$
  select draw_join_v2(p, (select id from w), 'device-' || p) ->> 'ok' $$;
create function pg_temp.item() returns jsonb language sql as $$
  select x from jsonb_array_elements(draws_overview() -> 'items') x where x ->> 'reward_id' = (select id::text from w) $$;
select throws_ok($$select pg_temp.join_('01000000872')$$, 'P0001', 'الجايزة دي للبث بس: ادخل البث وانضم من جواه', 'not from the prizes page');
select is((select points from members where phone = '01000000872'), 100, 'and nothing is paid');
select is(pg_temp.item() ->> 'live_only', 'true', 'the page knows');
select is(pg_temp.item() ->> 'live_id', null, 'no broadcast has it yet');

select pg_temp.as_('h');
create temp table s as select (live_start('01000000871', 'سحب') ->> 'id')::uuid as id;
update live_streams set status = 'live', started_at = now() where id = (select id from s);
select pg_temp.as_('a');
select live_join('01000000872', (select id from s));
select throws_ok($$select pg_temp.join_('01000000872')$$, 'P0001', null, 'not from a broadcast without this prize');
select pg_temp.as_('h');
select live_pin_reward('01000000871', (select id from s), (select id from w));
select is((select x ->> 'live_only' from jsonb_array_elements(live_my_rewards('01000000871')) x where x ->> 'id' = (select id::text from w)),
  'true', 'the host sees which one is for the broadcast');
select pg_temp.as_('b');
select is(pg_temp.item() ->> 'live_id', (select id::text from s), 'the page leads to the broadcast');
select throws_ok($$select pg_temp.join_('01000000873')$$, 'P0001', null, 'not without going in');
select pg_temp.as_('a');
update live_viewers set last_at = now() - interval '2 minutes';
select throws_ok($$select pg_temp.join_('01000000872')$$, 'P0001', null, 'nor after leaving it');
update live_viewers set last_at = now(), kicked = true;
select throws_ok($$select pg_temp.join_('01000000872')$$, 'P0001', null, 'nor after being put out');
update live_viewers set kicked = false;
select is(pg_temp.join_('01000000872'), 'true', 'a viewer joins');
select is((select points from members where phone = '01000000872'), 90, 'and pays');
update rewards set live_only = false where id = (select id from w);
select pg_temp.as_('b');
select is(pg_temp.join_('01000000873'), 'true', 'a general prize: from anywhere');

select * from finish();
rollback;

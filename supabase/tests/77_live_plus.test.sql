-- Followers' notice, reactions, pins and announced broadcasts (20270301000000_live_plus.sql).
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(28);
-- Whatever the hour these run at.
update settings set value = '0'::jsonb where key = 'push_quiet_default';

create function pg_temp.as_(p_who text) returns void language plpgsql as $$
begin
  perform set_config('request.headers', json_build_object(
    'x-fw-token', coalesce((select token from tok where who = p_who), ''), 'cf-connecting-ip', '9.9.9.6')::text, true);
end $$;
create temp table tok (who text primary key, token text);
select pg_temp.as_('');
insert into tok select 'h', register_account('متجر النور', '01000000771', null, '1111', null) ->> 'token';
insert into tok select 'a', register_account('منى علي', '01000000772', null, '2222', null) ->> 'token';
insert into tok select 'b', register_account('كريم سعد', '01000000773', null, '3333', null) ->> 'token';
insert into tok select 'c', register_account('هالة عمر', '01000000774', null, '4444', null) ->> 'token';
update members set can_advertise = true where phone = '01000000771';
update settings set value = '1'::jsonb where key = 'live_on';
delete from member_follows;
delete from follows;
insert into member_follows (follower, followee) values ('01000000772', '01000000771'), ('01000000774', '01000000771');
insert into follows (follower_phone, advertiser_phone) values ('01000000772', '01000000771');
insert into member_blocks (blocker, blocked) values ('01000000774', '01000000771');
create function pg_temp.told(p text) returns integer language sql as $$
  select count(*)::int from user_notifications where phone = p and title like '%بدأ بث مباشر' $$;

-- An announced broadcast.
select pg_temp.as_('a');
select throws_ok($$select live_plan_create('01000000772', 'x', now() + interval '1 hour')$$, 'P0001', null,
  'a plain member announces nothing');
select pg_temp.as_('h');
select throws_ok($$select live_plan_create('01000000771', 'x', now())$$, 'P0001', null, 'not for right now');
create temp table p as select live_plan_create('01000000771', ' عروض  الجمعة ', now() + interval '20 minutes') as id;
select throws_ok($$select live_remind('01000000771', (select id from p), true)$$, 'P0001', null,
  'the host needs no «remind me»');
select pg_temp.as_('b');
select is(live_now('01000000773') -> 'plans' -> 0 ->> 'title', 'عروض الجمعة', 'members see it');
select live_remind('01000000773', (select id from p), true);
select is(live_now('01000000773') -> 'plans' -> 0 ->> 'reminded', 'true', 'and ask to be reminded');
select throws_ok($$select live_plan_cancel('01000000773', (select id from p))$$, 'P0001', null, 'only its host cancels it');
select is(send_live_reminders(), 0, 'not yet');
update live_plans set starts_at = now() + interval '9 minutes';
insert into member_notification_prefs (phone, muted, quiet_on, quiet_from, quiet_to)
values ('01000000773', '{follows}', true, 0, 1439);
select is(send_live_reminders(), 1, 'ten minutes before');
select is(send_live_reminders(), 0, 'once');
select is((select push from user_notifications where phone = '01000000773' and data ? 'live_plan'), true,
  'the one I asked for reaches the phone even in quiet hours');

-- Going live.
insert into live_streams (id, host, title) values ('00000000-0000-4000-8000-000000000771', '01000000771', 'عروض');
update live_streams set status = 'live', started_at = now(), sfu_session = 'x';
select is(pg_temp.told('01000000772'), 1, 'a follower hears once, though they follow twice');
select is(pg_temp.told('01000000773'), 1, 'and whoever asked to be reminded');
select is((select push from user_notifications where phone = '01000000773' and title like '%بدأ%'), false,
  'a muted kind stays in the list');
select is(pg_temp.told('01000000774'), 0, 'not whoever blocked the host');
select is((select closed_at is not null from live_plans), true, 'the announcement is done');
update live_streams set rev = 2, sfu_session = 'y';
insert into live_streams (id, host) values ('00000000-0000-4000-8000-000000000772', '01000000771');
update live_streams set status = 'live', started_at = now() where id = '00000000-0000-4000-8000-000000000772';
select is(pg_temp.told('01000000772'), 1, 'not again after a cut or a new start');
delete from live_streams where id = '00000000-0000-4000-8000-000000000772';

-- Reactions.
select pg_temp.as_('a');
create function pg_temp.st() returns jsonb language sql as $$
  select live_state('01000000772', '00000000-0000-4000-8000-000000000771') $$;
select live_react('01000000772', '00000000-0000-4000-8000-000000000771', 'heart', 5);
select is((select count(*)::int from live_reactions), 0, 'only from whoever is watching');
insert into live_viewers (stream_id, phone) values ('00000000-0000-4000-8000-000000000771', '01000000772');
select live_react('01000000772', '00000000-0000-4000-8000-000000000771', 'heart', 5000);
select live_react('01000000772', '00000000-0000-4000-8000-000000000771', 'heart', 5);
select is(pg_temp.st() -> 'reactions', '{"heart": 20}'::jsonb, 'counted, with a limit on each send and on how often');
select throws_ok($$select live_react('01000000772', '00000000-0000-4000-8000-000000000771', 'x', 1)$$, 'P0001', null,
  'known ones only');

-- Pins.
insert into coupons (id, owner_phone, title, description, points_cost, quantity, remaining, status)
values ('00000000-0000-4000-8000-0000000007c1', '01000000771', 'خصم 20%', '', 10, 5, 5, 'published'),
       ('00000000-0000-4000-8000-0000000007c2', '01000000773', 'مش بتاعه', '', 10, 5, 5, 'published');
select throws_ok($$select live_pin_note('01000000772', '00000000-0000-4000-8000-000000000771', 'x')$$, 'P0001', null,
  'a viewer pins nothing');
select throws_ok($$select live_pin_coupon('01000000772', '00000000-0000-4000-8000-000000000771', null)$$, 'P0001', null,
  'nor takes a coupon off');
select pg_temp.as_('h');
select throws_ok($$select live_pin_coupon('01000000771', '00000000-0000-4000-8000-000000000771', '00000000-0000-4000-8000-0000000007c2')$$,
  'P0001', null, 'the host pins only their own coupon');
select live_pin_coupon('01000000771', '00000000-0000-4000-8000-000000000771', '00000000-0000-4000-8000-0000000007c1');
select live_pin_note('01000000771', '00000000-0000-4000-8000-000000000771', ' السعر  ٢٠٠ جنيه ');
select pg_temp.as_('a');
select is(pg_temp.st() ->> 'note', 'السعر ٢٠٠ جنيه', 'viewers see the note');
select is(pg_temp.st() -> 'coupon' ->> 'title', 'خصم 20%', 'and the coupon');
update coupons set status = 'rejected' where id = '00000000-0000-4000-8000-0000000007c1';
select is(pg_temp.st() -> 'coupon', 'null'::jsonb, 'which goes when it is no longer for sale');

select is(live_now('01000000772') ->> 'open', 'true', 'the host is told whether members can see it');
select ok(not has_function_privilege('anon', 'public.send_live_reminders()', 'execute'), 'the reminders are the clock''s');
delete from members where phone = '01000000771';
select is((select count(*)::int from live_plans) + (select count(*)::int from live_reactions), 0, 'gone with the account');

select * from finish();
rollback;

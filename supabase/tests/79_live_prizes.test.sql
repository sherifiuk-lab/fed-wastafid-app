-- A prize and its draw inside a broadcast (20270302000000_live_voices.sql).
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(22);

create function pg_temp.as_(p_who text) returns void language plpgsql as $$
begin
  perform set_config('request.headers', json_build_object(
    'x-fw-token', coalesce((select token from tok where who = p_who), ''), 'cf-connecting-ip', '9.9.9.8')::text, true);
end $$;
create temp table tok (who text primary key, token text);
select pg_temp.as_('');
insert into tok select 'h', register_account('متجر النور', '01000000791', null, '1111', null) ->> 'token';
insert into tok select 'a', register_account('منى علي', '01000000792', null, '2222', null) ->> 'token';
update members set can_advertise = true where phone = '01000000791';
update settings set value = '1'::jsonb where key = 'live_on';
insert into rewards (id, title, points, min_participants, countdown_minutes, owner_phone) values
  ('00000000-0000-0000-0000-000000000791', 'خلاط', 5, 1, 30, '01000000791'),
  ('00000000-0000-0000-0000-000000000792', 'مش بتاعته', 5, 1, 30, null);
select pg_temp.as_('h');
create temp table s as select (live_start('01000000791', 'سحب') ->> 'id')::uuid as id;
update live_streams set status = 'live', started_at = now() where id = (select id from s);

select is(jsonb_array_length(live_my_rewards('01000000791')), 1, 'the host picks from their own prizes');
select throws_ok($$select live_pin_reward('01000000791', (select id from s), '00000000-0000-0000-0000-000000000792')$$,
  'P0001', null, 'not from others''');
select live_pin_reward('01000000791', (select id from s), '00000000-0000-0000-0000-000000000791');
select throws_ok($$select live_draw_now('01000000791', (select id from s))$$, 'P0001', 'مفيش مشتركين لسه', 'nobody to draw');
select live_show_draw('01000000791', (select id from s), true);
select is(live_state('01000000791', (select id from s)) -> 'prize' ->> 'show', 'true', 'the wheel shows before the draw has a time');

select pg_temp.as_('a');
select live_join('01000000792', (select id from s)) is not null;
select is(live_state('01000000792', (select id from s)) -> 'prize' ->> 'id', '00000000-0000-0000-0000-000000000791',
  'viewers see the prize');
select throws_ok($$select live_pin_reward('01000000792', (select id from s), null)$$, 'P0001', null, 'and cannot change it');
select is(draw_join('01000000792', '00000000-0000-0000-0000-000000000791') ->> 'ok', 'true', 'they join while watching');
select is(live_state('01000000792', (select id from s)) -> 'prize' ->> 'ready', 'true', 'its draw falls inside the broadcast');
select throws_ok($$select live_show_draw('01000000792', (select id from s), true)$$, 'P0001', null, 'only the host shows it');

select is(live_draw('01000000792', (select id from s)) -> 'newest' ->> 0, 'منى علي', 'who joined last');
select is(live_draw('01000000792', (select id from s)) -> 'item' ->> 'me_joined', 'true', 'the draw as I see it');
select throws_ok($$select live_draw_now('01000000792', (select id from s))$$, 'P0001', null, 'a viewer cannot start it');

select pg_temp.as_('h');
create temp table mark as select live_state('01000000791', (select id from s)) -> 'prize' ->> 'mark' as m;
update draw_rounds set status = 'open', draw_at = null;
select live_draw_now('01000000791', (select id from s));
select is((select status || (draw_at = now() + interval '10 seconds') from draw_rounds), 'countingtrue',
  'an advertiser need not wait for the number, as the admin');
update draw_rounds set status = 'counting', draw_at = now() + interval '3 hours';
select live_draw_now('01000000791', (select id from s));
select is((select draw_at from draw_rounds), now() + interval '10 seconds', 'then ten seconds, not three hours');
select live_draw_now('01000000791', (select id from s));
select isnt(live_state('01000000791', (select id from s)) -> 'prize' ->> 'mark', (select m from mark), 'the apps are told');
update draw_rounds set draw_at = now();
select is(live_draw('01000000791', (select id from s)) -> 'item' -> 'winners' -> 0 ->> 'name', 'منى علي',
  'the first to ask when it is time runs the draw');
select is(live_state('01000000791', (select id from s)) -> 'prize' ->> 'ready', 'true', 'and it stays for the result');
select throws_ok($$select live_draw_now('01000000791', (select id from s))$$, 'P0001', 'الجولة دي اتسحبت خلاص', 'once only');
select live_pin_reward('01000000791', (select id from s), '00000000-0000-0000-0000-000000000791');
select is((select draw_on from live_streams), true, 'the same prize again changes nothing');
select live_pin_reward('01000000791', (select id from s), null);
select is(live_state('01000000791', (select id from s)) -> 'prize', 'null'::jsonb, 'taken off');
select is((select draw_on from live_streams), false, 'with its draw');

update draw_rounds set drawn_at = now() - interval '1 hour';
select live_pin_reward('01000000791', (select id from s), '00000000-0000-0000-0000-000000000791');
select throws_ok($$select live_show_draw('01000000791', (select id from s), true)$$, 'P0001', null, 'not an old result');

select * from finish();
rollback;

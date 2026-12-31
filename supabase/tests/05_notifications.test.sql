-- Member notifications (HANDOFF §3.6, §7.4): written by triggers, private to each member,
-- push only for the countdown and wins. Run with: supabase test db
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(26);
-- Whatever the hour these run at.
update settings set value = '0'::jsonb where key = 'push_quiet_default';

-- These checks count from the old single starting point (welcome points: 16_welcome_and_waves).
update settings set value = '1'::jsonb where key = 'welcome_points';

create function pg_temp.hdr(p_token text, p_ip text default '7.7.7.7') returns void language sql as $$
  select set_config('request.headers', json_build_object('x-fw-token', coalesce(p_token, ''), 'cf-connecting-ip', p_ip)::text, true);
$$;
create temp table tok (who text primary key, token text);
create function pg_temp.keep(p_who text, p_payload jsonb) returns void language sql as $$
  insert into tok values (p_who, p_payload ->> 'token') on conflict (who) do update set token = excluded.token;
$$;
create function pg_temp.t(p_who text) returns text language sql as $$ select token from tok where who = p_who $$;
create function pg_temp.kinds(p_phone text) returns text[] language sql as $$
  select coalesce(array_agg(kind order by kind), '{}') from user_notifications where phone = p_phone $$;

select pg_temp.hdr(null);
select pg_temp.keep('a', register_account('أحمد', '01000000001', null, '1111', null));
select pg_temp.keep('b', register_account('بسمة', '01000000002', null, '2222', null));
update members set points = 50 where phone in ('01000000001', '01000000002');

-- Points ------------------------------------------------------------------------------
select pg_temp.hdr(null, '8.8.8.1');
select track_open('01000000001', null, 'device-notif-1');
select is(pg_temp.kinds('01000000001'), array['points'], 'a rewarded link open notifies the link owner');
select is((select title from user_notifications where phone = '01000000001'), 'كسبت +1 نقطة', 'with the points');
select ok(not (select push from user_notifications where phone = '01000000001'),
  'points wait for the day''s message (migration 20270310)');
select track_open('01000000001', null, 'device-notif-2');
select is((select count(*)::int from user_notifications where phone = '01000000001'), 1,
  'an open that earns nothing (same network) does not notify');
select pg_temp.hdr(null, '8.8.8.2');
select register_account('جديد', '01000000003', null, '3333', '01000000001');
select is((select count(*)::int from user_notifications where phone = '01000000001' and title = 'كسبت +5 نقاط'), 1,
  'a sign-up from my link notifies me');

-- Draws: join, countdown (push), win (push) / result, refund -------------------------------
insert into rewards (title, points, sort_order, min_participants, winners_count, deduct_points)
values ('كارت', 5, 1, 2, 1, true), ('مرتجع', 3, 2, 10, 1, true);
select pg_temp.hdr(pg_temp.t('a'));
select draw_join('01000000001', (select id from rewards where title = 'كارت'));
select ok('draw_join' = any (pg_temp.kinds('01000000001')), 'joining notifies');
select pg_temp.hdr(pg_temp.t('b'));
select draw_join('01000000002', (select id from rewards where title = 'كارت'));
select is((select count(*)::int from user_notifications where kind = 'draw_countdown'), 2,
  'the countdown notifies every entrant');
select ok((select bool_and(push) from user_notifications where kind = 'draw_countdown'), 'countdown is pushed');
select is((select data ->> 'route' from user_notifications where kind = 'draw_countdown' limit 1),
  '/rewards/draw/' || (select id from rewards where title = 'كارت')::text, 'and links to that draw');

update draw_rounds set draw_at = now() - interval '1 second' where reward_title = 'كارت' and status = 'counting';
select run_due_draws();
select is((select count(*)::int from user_notifications where kind = 'draw_win'), 1, 'one winner notified');
select is((select count(*)::int from user_notifications where kind = 'draw_result'), 1, 'the other entrant gets the result');
select is((select phone from user_notifications where kind = 'draw_win'),
  (select phone from draw_winners w join draw_rounds r on r.id = w.round_id where r.reward_title = 'كارت'),
  'the win goes to the actual winner');
select ok((select push from user_notifications where kind = 'draw_win'), 'wins are pushed');
select ok((select bool_and(push) from user_notifications where kind = 'draw_result'),
  'results reach the phone too (migration 20261210)');

select pg_temp.hdr(pg_temp.t('a'));
select draw_join('01000000001', (select id from rewards where title = 'مرتجع'));
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000ad', 'admin@test.local');
insert into admins values ('00000000-0000-0000-0000-0000000000ad');
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000ad', true);
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000ad"}', true);
select admin_draw_action((select id from rewards where title = 'مرتجع'), 'new_round');
select is((select title from user_notifications where kind = 'draw_refund'), 'رجعتلك 3 نقطة', 'a restarted round tells about the refund');
select set_config('request.jwt.claim.sub', '', true);
select set_config('request.jwt.claims', '', true);

insert into rewards (title, points, sort_order, min_participants, winners_count, deduct_points) values ('فوري', 1, 3, 50, 1, false);
select draw_join('01000000001', (select id from rewards where title = 'فوري'));
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000ad', true);
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000ad"}', true);
select admin_draw_action((select id from rewards where title = 'فوري'), 'draw_now');
select set_config('request.jwt.claim.sub', '', true);
select set_config('request.jwt.claims', '', true);
select is((select count(*)::int from user_notifications n where n.kind = 'draw_countdown'
            and n.data ->> 'reward_id' = (select id from rewards where title = 'فوري')::text), 0,
  'an admin "draw now" does not announce a 59-minute countdown');

-- Reading and marking ---------------------------------------------------------------------
select pg_temp.hdr(pg_temp.t('a'));
create temp table mine as select my_notifications('01000000001') as j;
select ok((select (j ->> 'unread')::int from mine) >= 4, 'unread count');
select is((select j -> 'items' -> 0 ->> 'read' from mine), 'false', 'items come newest first, unread');
select ok((select j::text from mine) !~ '01000000002', 'no one else''s notifications');
select throws_ok($$select my_notifications('01000000002')$$, '28000', null, 'only with my own session');
select ok(mark_notifications_read('01000000001', array[(select (j -> 'items' -> 0 ->> 'id')::uuid from mine)]) = 1,
  'mark one as read');
select ok(mark_notifications_read('01000000001') > 0, 'mark all as read');
select is((my_notifications('01000000001') ->> 'unread')::int, 0, 'nothing left unread');

-- Push tokens --------------------------------------------------------------------------------
select lives_ok($$select register_push_token('01000000001', repeat('t', 40), 'android')$$, 'register a device token');
select throws_like($$select register_push_token('01000000001', 'short', 'android')$$, '%غير صالحة%', 'tokens are validated');
select pg_temp.hdr(null);
select lives_ok(format('select unregister_push_token(%L)', repeat('t', 40)), 'forget the token on logout');

select * from finish();
rollback;

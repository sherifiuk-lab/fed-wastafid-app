-- What a broadcast leaves behind, and its poll, goal, timer, gift and second round (20270303000000_live_history.sql).
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(57);

create function pg_temp.as_(p_who text) returns void language plpgsql as $$
begin
  perform set_config('request.headers', json_build_object(
    'x-fw-token', coalesce((select token from tok where who = p_who), ''), 'cf-connecting-ip', '9.9.9.7')::text, true);
end $$;
create temp table tok (who text primary key, token text);
select pg_temp.as_('');
insert into tok select 'h', register_account('متجر النور', '01000000801', null, '1111', null) ->> 'token';
insert into tok select 'a', register_account('منى علي', '01000000802', null, '2222', null) ->> 'token';
insert into tok select 'b', register_account('كريم سعد', '01000000803', null, '3333', null) ->> 'token';
update members set can_advertise = true where phone = '01000000801';
update members set points = 100, avatar = 'https://x.test/a.jpg' where phone = '01000000802';
update members set points = 100, avatar = 'data:image/png;base64,AAAA' where phone = '01000000803';
update settings set value = '1'::jsonb where key = 'live_on';
insert into coupons (id, owner_phone, title, points_cost, quantity, remaining) values
  ('00000000-0000-0000-0000-000000000801', '01000000801', 'خصم 20%', 10, 5, 5),
  ('00000000-0000-0000-0000-000000000802', '01000000801', 'هدية', 10, 5, 5),
  ('00000000-0000-0000-0000-000000000803', null, 'مش بتاعه', 10, 5, 5);
insert into rewards (id, title, points, min_participants, countdown_minutes, owner_phone) values
  ('00000000-0000-0000-0000-000000000801', 'خلاط', 5, 2, 30, '01000000801');
insert into reward_secrets (reward_id, prize_codes) values ('00000000-0000-0000-0000-000000000801', E'CODE1\nCODE2');

select pg_temp.as_('h');
create temp table s as select (live_start('01000000801', 'عروض') ->> 'id')::uuid as id;
update live_streams set status = 'live', started_at = now() - interval '5 minutes' where id = (select id from s);
create function pg_temp.st(p text) returns jsonb language sql as $$ select live_state(p, (select id from s)) $$;
select pg_temp.as_('a'); select live_join('01000000802', (select id from s));
select live_comment('01000000802', (select id from s), 'مساء الخير');
select pg_temp.as_('b'); select live_join('01000000803', (select id from s));
select live_comment('01000000803', (select id from s), 'السعر كام');
select is(pg_temp.st('01000000803') -> 'comments' -> 0 ->> 'avatar', 'https://x.test/a.jpg', 'a comment comes with its face');
select is(pg_temp.st('01000000803') -> 'comments' -> 1 ->> 'avatar', '', 'but not with a whole picture inside');

-- The timer.
select pg_temp.as_('h');
select throws_ok($$select live_coupon_timer('01000000801', (select id from s), 3)$$, 'P0001', 'ثبّت كوبون الأول', 'nothing to time');
select live_pin_coupon('01000000801', (select id from s), '00000000-0000-0000-0000-000000000801');
select is(pg_temp.st('01000000801') -> 'coupon_left', 'null'::jsonb, 'no time at first');
select throws_ok($$select live_coupon_timer('01000000801', (select id from s), 90)$$, 'P0001', null, 'an hour at most');
select live_coupon_timer('01000000801', (select id from s), 3);
select is((pg_temp.st('01000000801') ->> 'coupon_left')::int, 180, 'three minutes, for everyone');
select pg_temp.as_('a');
select throws_ok($$select live_coupon_timer('01000000802', (select id from s), 3)$$, 'P0001', null, 'the host only');
select redeem_coupon('01000000802', '00000000-0000-0000-0000-000000000801');
select is((select stream_id from coupon_redemptions where phone = '01000000802'), (select id from s), 'the sale remembers the broadcast');
select is((pg_temp.st('01000000802') ->> 'sold')::int, 0, 'viewers are not told the sales');
update live_streams set coupon_until = now() - interval '1 second';
select is(pg_temp.st('01000000802') -> 'coupon', 'null'::jsonb, 'its time over, it leaves the broadcast');
select pg_temp.as_('b');
select redeem_coupon('01000000803', '00000000-0000-0000-0000-000000000801');
select is((select stream_id from coupon_redemptions where phone = '01000000803'), null, 'a sale after that is not the broadcast''s');
select pg_temp.as_('h');
select is((pg_temp.st('01000000801') ->> 'sold')::int, 1, 'the host sees them');
select live_pin_coupon('01000000801', (select id from s), '00000000-0000-0000-0000-000000000801');
select isnt(pg_temp.st('01000000801') -> 'coupon', 'null'::jsonb, 'pinned again, it is back');
select live_coupon_timer('01000000801', (select id from s), 3);
select live_pin_coupon('01000000801', (select id from s), null);

-- The goal.
select throws_ok($$select live_goal('01000000801', (select id from s), 5, '00000000-0000-0000-0000-000000000802')$$, 'P0001', null, 'ten at least');
select throws_ok($$select live_goal('01000000801', (select id from s), 20, '00000000-0000-0000-0000-000000000803')$$, 'P0001', null, 'their own coupon only');
select pg_temp.as_('a'); select live_react('01000000802', (select id from s), 'heart', 15);
select pg_temp.as_('h'); select live_goal('01000000801', (select id from s), 20, '00000000-0000-0000-0000-000000000802');
select is(pg_temp.st('01000000801') -> 'goal', '{"n": 20, "now": 0, "done": false, "title": "هدية"}'::jsonb, 'counted from now');
select pg_temp.as_('b'); select live_react('01000000803', (select id from s), 'fire', 12);
select is((pg_temp.st('01000000803') -> 'goal' ->> 'now')::int, 12, 'it fills up');
update live_viewers set reacted_at = null;
select live_react('01000000803', (select id from s), 'fire', 12);
select is(pg_temp.st('01000000803') -> 'coupon' ->> 'title', 'هدية', 'reached: the coupon is out');
select is((pg_temp.st('01000000803') -> 'goal' ->> 'done')::boolean, true, 'and it says so');
update live_streams set goal_at = goal_at - interval '2 minutes';
select is(pg_temp.st('01000000803') -> 'goal', 'null'::jsonb, 'for a minute');
select pg_temp.as_('h');
select live_pin_coupon('01000000801', (select id from s), null);
select is(pg_temp.st('01000000801') -> 'coupon', 'null'::jsonb, 'once: the host may take it off');
select live_goal('01000000801', (select id from s), null, null);
select is(pg_temp.st('01000000801') -> 'goal', 'null'::jsonb, 'and the goal');

-- The poll.
select throws_ok($$select live_poll('01000000801', (select id from s), 'أنهي لون؟', array['أحمر', ' '])$$, 'P0001', null, 'two choices at least');
select live_poll('01000000801', (select id from s), ' أنهي  لون؟ ', array['أحمر', 'أزرق', '']);
select is(pg_temp.st('01000000801') -> 'poll' ->> 'question', 'أنهي لون؟', 'one question');
create temp table p as select (pg_temp.st('01000000801') -> 'poll' ->> 'id')::uuid as id;
select pg_temp.as_('a');
select throws_ok($$select live_poll('01000000802', (select id from s), 'x', array['a', 'b'])$$, 'P0001', null, 'the host asks');
select throws_ok($$select live_poll_vote('01000000802', (select id from p), 3)$$, 'P0001', null, 'an empty choice is not one');
select live_poll_vote('01000000802', (select id from p), 2);
select live_poll_vote('01000000802', (select id from p), 1);
select is(pg_temp.st('01000000802') -> 'poll' -> 'votes', '[0, 1]'::jsonb, 'one vote each, kept');
select is((pg_temp.st('01000000802') -> 'poll' ->> 'mine')::int, 2, 'mine');
select pg_temp.as_('h'); select live_poll_close('01000000801', (select id from s));
select is((pg_temp.st('01000000801') -> 'poll' ->> 'open')::boolean, false, 'closed, its result stays');
select pg_temp.as_('b');
select throws_ok($$select live_poll_vote('01000000803', (select id from p), 1)$$, 'P0001', 'التصويت ده خلص', 'too late');
update live_polls set closed_at = now() - interval '2 minutes';
select is((pg_temp.st('01000000803') -> 'poll' ->> 'open')::boolean, false, 'as long as the host leaves it');
select throws_ok($$select live_poll_remove('01000000803', (select id from s))$$, 'P0001', 'البث ده مش بتاعك', 'not for a viewer to take off');
select pg_temp.as_('h'); select live_poll_remove('01000000801', (select id from s));
select is(pg_temp.st('01000000801') -> 'poll', 'null'::jsonb, 'then the host takes it off');
select pg_temp.as_('b');
select is(pg_temp.st('01000000803') -> 'poll', 'null'::jsonb, 'for everybody');

-- The second round.
select pg_temp.as_('h'); select live_pin_reward('01000000801', (select id from s), '00000000-0000-0000-0000-000000000801');
select throws_ok($$select live_again('01000000801', (select id from s))$$, 'P0001', 'مفيش حد يدخل جولة تانية', 'after the first one');
select pg_temp.as_('a'); select draw_join('01000000802', '00000000-0000-0000-0000-000000000801');
select pg_temp.as_('b'); select draw_join('01000000803', '00000000-0000-0000-0000-000000000801');
update draw_rounds set draw_at = now();
select live_draw('01000000803', (select id from s));
select is((select count(*)::int from live_draws), 1, 'the draw remembers the broadcast');
select is((pg_temp.st('01000000803') ->> 'again')::boolean, false, 'not for viewers');
select pg_temp.as_('h');
select is((pg_temp.st('01000000801') ->> 'again')::boolean, true, 'the host may go again');
-- now() stands still inside a test.
update draw_rounds set created_at = created_at - interval '1 minute';
create temp table first_ as select w.* from draw_winners w;
select live_again('01000000801', (select id from s));
select is((select array_agg(e.phone || e.points_paid) from draw_entries e join draw_rounds r on r.id = e.round_id where r.status = 'counting'),
  (select array_agg(p || '0') from unnest(array['01000000802', '01000000803']) p where p <> (select phone from first_)),
  'everyone but the winner is in, free');
select is((pg_temp.st('01000000801') ->> 'second')::boolean, true, 'the apps say it is the second one');
select throws_ok($$select live_again('01000000801', (select id from s))$$, 'P0001', 'الجولة التانية مرة واحدة في البث', 'once');
select throws_ok(format('insert into draw_entries (round_id, phone, name, points_paid) select id, %L, %L, 0 from draw_rounds where status = %L',
  (select phone from first_), 'x', 'counting'), 'P0001', 'إنت كسبت الجولة الأولى، الجولة دي لباقي الناس', 'its winner cannot come back');
update draw_rounds set draw_at = now() where status = 'counting';
select live_draw('01000000801', (select id from s));
select is((select array_agg(prize_code order by prize_code) from draw_winners), array['CODE1', 'CODE2'], 'another code for another winner');
select is((select count(distinct phone)::int from draw_winners), 2, 'and another winner');
savepoint one_code;
update reward_secrets set prize_codes = 'ONLY';
update draw_rounds set status = 'counting' where code_from > 0;
delete from draw_winners w using draw_rounds r where r.id = w.round_id and r.code_from > 0;
select _run_draw(id) from draw_rounds where code_from > 0;
select is((select w.prize_code from draw_winners w join draw_rounds r on r.id = w.round_id where r.code_from > 0), '',
  'one winner''s only code is not given twice');
rollback to one_code;

-- The gift.
select pg_temp.as_('a');
select throws_ok($$select live_gift('01000000802', (select id from s), '00000000-0000-0000-0000-000000000801', 3)$$, 'P0001', null, 'the host gives');
select pg_temp.as_('h');
select throws_ok($$select live_gift('01000000801', (select id from s), '00000000-0000-0000-0000-000000000801', 3)$$, 'P0001', null,
  'not to who has it already');
update live_streams set status = 'ended', ended_at = now(), ended_by = 'host';
select is(live_gift('01000000801', (select id from s), '00000000-0000-0000-0000-000000000802', 1), 1, 'also after the end');
select is((select phone || points || gift from coupon_redemptions where gift), '010000008030true', 'to the first one, free');
select is((select remaining from coupons where title = 'هدية'), 4, 'one less');
select throws_ok($$select live_gift('01000000801', (select id from s), '00000000-0000-0000-0000-000000000802', 1)$$, 'P0001', 'الهدية اتبعتت خلاص', 'once');

-- After it.
select is((select x - 'id' - 'started_at' - 'winners' from jsonb_array_elements(live_history('01000000801')) x),
  '{"title": "عروض", "seconds": 300, "peak": 2, "taps": 39, "viewers": 2, "sold": 1}'::jsonb, 'my broadcasts');
select is((select array[(x ->> 'comments_n')::int, jsonb_array_length(x -> 'sales'), jsonb_array_length(x -> 'fans'),
                        jsonb_array_length(x -> 'winners'), jsonb_array_length(x -> 'polls')]
             from live_summary('01000000801', (select id from s)) x), array[2, 2, 2, 2, 1], 'one of them, whole');
select pg_temp.as_('a');
select throws_ok($$select live_summary('01000000802', (select id from s))$$, 'P0001', null, 'not to its viewers');
select is(live_history('01000000802'), '[]'::jsonb, 'who have none');
select is((select array[x ->> 'streams', x ->> 'taps', x -> 'items' -> 0 -> 'coupons' ->> 0, x -> 'items' -> 0 -> 'won' ->> 0]
             from my_live_activity('01000000802') x), array['1', '15', 'خصم 20%', 'خلاط'], 'but what they did there');
select throws_ok($$select my_live_activity('01000000803')$$, null, null, 'mine only');

select * from finish();
rollback;

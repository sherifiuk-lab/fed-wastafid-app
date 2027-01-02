-- One prize for one person. Run with: supabase test db
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(47);

create function pg_temp.hdr(p_token text, p_ip text default '9.9.9.9') returns void language sql as $$
  select set_config('request.headers',
                    json_build_object('x-fw-token', coalesce(p_token, ''), 'cf-connecting-ip', p_ip)::text, true);
$$;
create function pg_temp.admin(p_on boolean) returns void language sql as $$
  select set_config('request.jwt.claims',
    case when p_on then '{"sub":"00000000-0000-0000-0000-0000000000ad","role":"authenticated"}' else '' end, true);
$$;
create temp table tok (who text primary key, token text);
create function pg_temp.keep(p_who text, p_payload jsonb) returns void language sql as $$
  insert into tok values (p_who, p_payload ->> 'token');
$$;
create function pg_temp.as_(p_who text) returns void language sql as $$
  select pg_temp.hdr((select token from tok where who = p_who), '10.0.0.' || length(p_who)) $$;
create function pg_temp.rid(p_title text default 'خمسمية جنيه') returns uuid language sql as $$
  select id from draw_rounds where reward_title = p_title order by created_at desc limit 1 $$;
create function pg_temp.row_(p_phone text) returns jsonb language sql as $$
  select x from jsonb_array_elements(admin_prizes()) x where x ->> 'phone' = p_phone $$;
create function pg_temp.st(p_phone text) returns text language sql as $$ select pg_temp.row_(p_phone) ->> 'status' $$;

insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000ad', 'boss@example.test');
insert into admins (user_id) values ('00000000-0000-0000-0000-0000000000ad');

select pg_temp.hdr(null, '10.0.0.1');
select pg_temp.keep('a', register_account('كريم حسن', '01000000911', null, '1111', null));
select pg_temp.hdr(null, '10.0.0.2');
select pg_temp.keep('bb', register_account('سامي فؤاد', '01000000922', null, '2222', null));
select pg_temp.hdr(null, '10.0.0.3');
select pg_temp.keep('ccc', register_account('منى علي', '01000000933', null, '3333', null));
select pg_temp.hdr(null, '10.0.0.4');
select pg_temp.keep('dddd', register_account('هدى', '01000000944', null, '4444', null));
update members set points = 100 where phone like '010000009%';

insert into rewards (title, points, min_participants, winners_count, cash) values ('خمسمية جنيه', 1, 50, 2, true);
insert into rewards (title, points, min_participants, winners_count) values ('كوبون', 1, 50, 1);

-- The numbers ------------------------------------------------------------------------
select is(_pay_key('٠١٠ ١٢٣٤ ٥٦٧٨'), '01012345678', 'Arabic digits and spaces');
select is(_pay_key('+20 1012345678'), '01012345678', 'with the country code');
select is(_pay_key('01012345678@InstaPay'), '01012345678', 'an InstaPay address on the same phone');
select is(_pay_key('Karim.H@instapay'), 'karim.h', 'a named address');

-- The condition ----------------------------------------------------------------------
select pg_temp.as_('a');
select is(draw_rule('01000000911'), false, 'not agreed yet');
select is(draw_rule('01000000911', true), true, 'agreed');
select is(draw_rule('01000000911'), true, 'asked once');
select throws_ok($$select draw_rule('01000000922', true)$$, '28000', null, 'nobody agrees for someone else');

-- The draw -----------------------------------------------------------------------------
select lives_ok($$select draw_join('01000000911', (select id from rewards where title = 'خمسمية جنيه'))$$, 'joining');
select ok((select cash from draw_rounds where id = pg_temp.rid()), 'the round knows its prize is money');
select ok(exists (select 1 from member_nets where phone = '01000000911'), 'the network is kept');
select ok((select bool_and(ip_hash ~ '^[0-9a-f]{64}$') from member_nets), 'as a code, not an address');
select pg_temp.as_('bb');
select draw_join('01000000922', (select id from rewards where title = 'خمسمية جنيه'));
select pg_temp.as_('ccc');
select draw_join('01000000933', (select id from rewards where title = 'خمسمية جنيه'));
update draw_entries set joined_at = now() - interval '1 hour' where phone = '01000000933';
insert into draw_winners (round_id, rank, phone, name) values
  (pg_temp.rid(), 1, '01000000911', 'كريم حسن'), (pg_temp.rid(), 2, '01000000922', 'سامي فؤاد');
update draw_rounds set status = 'drawn', drawn_at = now() where id = pg_temp.rid();

-- The winner -----------------------------------------------------------------------------
select pg_temp.as_('a');
select is(my_cash_prizes('01000000911') -> 0 ->> 'status', 'none', 'the prize waits for the number');
select throws_ok($$select prize_send('01000000911', pg_temp.rid(), 'vodafone', '0100', 'كريم حسن علي', true)$$,
  'رقم فودافون كاش لازم 11 رقم ويبدأ بـ 01', 'a wrong number');
select throws_ok($$select prize_send('01000000911', pg_temp.rid(), 'instapay', '01055555555', 'كريم حسن علي', false)$$,
  'علّم إن الرقم باسمك', 'the confirmation is needed');
select throws_ok($$select prize_send('01000000922', pg_temp.rid(), 'instapay', '01055555555', 'كريم حسن علي', true)$$,
  '28000', null, 'not from another account');
select is(prize_send('01000000911', pg_temp.rid(), 'instapay', '٠١٠٥٥٥٥٥٥٥٥', 'كريم حسن علي', true) -> 0 ->> 'status',
  'sent', 'the first is fine');
select throws_ok($$select prize_send('01000000911', pg_temp.rid(), 'instapay', '01066666666', 'كريم حسن علي', true)$$,
  'بياناتك وصلت قبل كده، لو فيها غلطة كلّم الإدارة', 'sent once');
select pg_temp.as_('ccc');
select throws_ok($$select prize_send('01000000933', pg_temp.rid(), 'instapay', '01077777777', 'منى علي حسن', true)$$,
  'الجايزة دي للفايز بس', 'winners only');
select is(my_cash_prizes('01000000933'), '[]'::jsonb, 'nothing for who did not win');

-- The same number from another account ------------------------------------------------------
select pg_temp.as_('bb');
select is(prize_send('01000000922', pg_temp.rid(), 'vodafone', '01055555555', 'سامي فؤاد علي', true) -> 0 ->> 'status',
  'review', 'held');
select is(my_cash_prizes('01000000922') -> 0 ->> 'reason', '', 'and not told what was found');
select is((select status from prize_claims where phone = '01000000911'), 'review', 'the first one waits too');

-- The admin ---------------------------------------------------------------------------------
select throws_ok($$select admin_prizes()$$, 'لا تملك صلاحية تنفيذ هذه العملية', 'admin only');
select throws_ok($$select admin_prize_action(pg_temp.rid(), '01000000911', 'paid')$$,
  'لا تملك صلاحية تنفيذ هذه العملية', 'admin only');
select pg_temp.admin(true);
select is(jsonb_array_length(admin_prizes()), 2, 'both winners');
select ok(pg_temp.row_('01000000922') -> 'links' -> 0 ->> 'phone' = '01000000911'
      and pg_temp.row_('01000000922') -> 'links' -> 0 -> 'why' @> '[{"kind": "same_account"}]', 'with the other account and why');
select throws_ok($$select admin_prize_action(pg_temp.rid(), '01000000922', 'paid')$$,
  'الجايزة واقفة للمراجعة، وافق عليها الأول', 'a held prize is not paid by mistake');
select lives_ok($$select admin_prize_action(pg_temp.rid(), '01000000911', 'approve')$$, 'passed');
select is(pg_temp.st('01000000911'), 'ready', 'ready');
select lives_ok($$select admin_prize_action(pg_temp.rid(), '01000000911', 'paid')$$, 'sent');
select throws_ok($$select admin_prize_action(pg_temp.rid(), '01000000911', 'reject', 'غلط')$$,
  'الجايزة دي اتحوّلت خلاص', 'nothing after paying');
select throws_ok($$select admin_prize_action(pg_temp.rid(), '01000000922', 'replace')$$,
  'ارفض الجايزة الأول، وبعدها اسحب فايز بديل', 'a substitute only after a rejection');
select throws_ok($$select admin_prize_action(pg_temp.rid(), '01000000922', 'reject', ' ')$$,
  'اكتب سبب الرفض، الفايز هيشوفه', 'with a reason');
select admin_prize_action(pg_temp.rid(), '01000000922', 'reject', 'أكتر من حساب لنفس الشخص');
select is(admin_prize_action(pg_temp.rid(), '01000000922', 'replace') ->> 'name', 'منى علي',
  'the substitute: joined, not a winner');
select is((select phone from draw_winners where round_id = pg_temp.rid() and rank = 2), '01000000933', 'in the same place');
select is(pg_temp.row_('01000000922') ->> 'replaced', 'true', 'the rejected one stays on record');
select ok(exists (select 1 from user_notifications where phone = '01000000933' and kind = 'draw_win'), 'told');
select admin_prize_action(pg_temp.rid(), '01000000933', 'reject', 'مابيردش');
select throws_ok($$select admin_prize_action(pg_temp.rid(), '01000000933', 'replace')$$,
  'مفيش مشتركين تانيين في السحب ده', 'nobody left, and never the rejected one again');
select pg_temp.admin(false);
select pg_temp.as_('bb');
select is(my_cash_prizes('01000000922') -> 0 ->> 'reason', 'أكتر من حساب لنفس الشخص', 'the rejected one sees the reason');

-- Evidence ------------------------------------------------------------------------------------
select is(_linked_accounts('01000000944'), '[]'::jsonb, 'nobody looks like this one');
insert into referral_signups (new_phone, inviter_phone, ip_hash) values ('01000000944', '01000000933', 'x');
select is(_linked_accounts('01000000944'), '[]'::jsonb, 'an invited friend is not an alert');
insert into posts (author, body, visibility) values ('01000000944', 'كل عام وانتم بخير', 'public'),
  ('01000000933', 'كل عام وانتم بخير', 'public');
select is((_linked_accounts('01000000944') -> 0 ->> 'score')::int, 5, 'the same words in the same second are');

-- Other prizes and deletion ---------------------------------------------------------------------
select draw_join('01000000922', (select id from rewards where title = 'كوبون'));
update rewards set cash = true where title = 'كوبون';
select ok((select cash from draw_rounds where id = pg_temp.rid('كوبون')), 'switching it on reaches the round that is on');
update member_nets set last_at = now() - interval '31 days' where phone = '01000000944';
select _member_nets_cleanup();
select ok(not exists (select 1 from member_nets where phone = '01000000944'), 'networks go after 30 days');
select _erase_member('01000000922');
select ok(not exists (select 1 from prize_claims where phone = '01000000922')
      and not exists (select 1 from member_nets where phone = '01000000922'), 'deleting the account takes its data');

select _erase_member('01000000911');
select results_eq($$select status, account || account_key || full_name from prize_claims where phone = '01000000911'$$,
  $$values ('paid', '')$$, 'of a paid prize only the fact stays');

select * from finish();
rollback;

-- «أنشئ إعلان / كوبون / جايزة»: approval opens all three, and owners edit coupons and prizes safely.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(37);

create function pg_temp.hdr(p_token text, p_ip text default '9.9.9.9') returns void language sql as $$
  select set_config('request.headers',
                    json_build_object('x-fw-token', coalesce(p_token, ''), 'cf-connecting-ip', p_ip)::text, true);
$$;
create function pg_temp.admin(p_on boolean) returns void language sql as $$
  select set_config('request.jwt.claim.sub', case when p_on then '00000000-0000-0000-0000-0000000000ad' else '' end, true),
         set_config('request.jwt.claims',
                    case when p_on then '{"sub":"00000000-0000-0000-0000-0000000000ad","role":"authenticated"}' else '' end, true);
$$;
create temp table tok (who text primary key, token text);
create function pg_temp.keep(p_who text, p_payload jsonb) returns void language sql as $$
  insert into tok values (p_who, p_payload ->> 'token') on conflict (who) do update set token = excluded.token;
$$;
create function pg_temp.t(p_who text) returns text language sql as $$ select token from tok where who = p_who $$;

insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000ad', 'admin@test.local');
insert into admins (user_id) values ('00000000-0000-0000-0000-0000000000ad');
update settings set value = '1'::jsonb where key = 'welcome_points';
update settings set value = 'true'::jsonb where key = 'member_content_needs_approval';
select pg_temp.hdr(null);
select pg_temp.keep('a', register_account('معلن', '01000000301', null, '1111', null));
select pg_temp.keep('b', register_account('مشتري', '01000000302', null, '2222', null));
select pg_temp.keep('c', register_account('مشتري تاني', '01000000303', null, '3333', null));
update members set points = 100, can_create_coupons = false where phone = '01000000301';
update members set points = 100 where phone in ('01000000302', '01000000303');


-- 1. Approval opens coupons and prizes -------------------------------------------------------------
insert into follows (follower_phone, advertiser_phone) values ('01000000302', '01000000301');
select pg_temp.hdr(pg_temp.t('a'));
select request_advertiser('01000000301', 'متجر', '01000000301', null, 'محلات');
select pg_temp.admin(true);
select admin_review_advertiser_request((select id from advertiser_requests where phone = '01000000301'), true, '');
select pg_temp.admin(false);
select is((select array[can_advertise, can_create_coupons, can_create_rewards] from members where phone = '01000000301'),
  array[true, true, true], 'approved: ads, coupons and prizes');

-- 2. Coupons ---------------------------------------------------------------------------------------
create temp table cp as select (advertiser_submit_coupon_v3('01000000301', 'خصم', 'على الشواحن', 10, 5,
  date_trunc('minute', now()) + interval '7 days', null, '') ->> 'id')::uuid as id;
create function pg_temp.edit(p_title text, p_qty int, p_days int, p_desc text default 'على الشواحن') returns text
language sql as $$
  select advertiser_edit_coupon('01000000301', (select id from cp), p_title, p_desc, 12, p_qty,
    date_trunc('minute', now()) + make_interval(days => p_days), null, 'أسوان') ->> 'status';
$$;
select is(pg_temp.edit('خصم 20%', 5, 7), 'pending', 'an edit of a waiting coupon still waits');
select pg_temp.admin(true);
update coupons set status = 'published' where id = (select id from cp);
select pg_temp.admin(false);
select is((select count(*)::int from user_notifications where phone = '01000000302' and title like 'كوبون جديد%'), 1,
  'followers hear about a new coupon');
select is(pg_temp.edit('خصم 20%', 6, 7), 'published', 'numbers and dates change at once');
select is((select remaining * 100 + points_cost from coupons where id = (select id from cp)), 612, 'with the new stock and price');
select is(pg_temp.edit('خصم 30%', 6, 7), 'pending', 'new words wait for the admin');
select pg_temp.admin(true);
update coupons set status = 'published' where id = (select id from cp);
select pg_temp.admin(false);
select is((select count(*)::int from user_notifications where phone = '01000000302' and title like 'كوبون جديد%'), 1,
  'an approved edit is not announced as new');

select throws_like(format('select advertiser_edit_coupon(''01000000301'', %L, ''x'', '''', 1, 1, now(), null, '''')', gen_random_uuid()),
  '%مش بتاعك%', 'not my coupon');
select pg_temp.hdr(pg_temp.t('b'));
select throws_like(format('select advertiser_edit_coupon(''01000000302'', %L, ''x'', '''', 1, 1, now() + interval ''1 day'', null, '''')', (select id from cp)),
  '%', 'a member can''t edit coupons');
update members set governorate = 'أسوان' where phone in ('01000000302', '01000000303');
select redeem_coupon('01000000302', (select id from cp));
select pg_temp.hdr(pg_temp.t('c'));
select redeem_coupon('01000000303', (select id from cp));
select pg_temp.hdr(pg_temp.t('a'));
select is((my_coupon_offers_v2('01000000301') -> 0 ->> 'locked')::boolean, true, 'bought and not received: locked');
select is(my_coupon_offers_v2('01000000301') -> 0 ->> 'description', 'على الشواحن', 'the list carries the details');
select throws_like($$select pg_temp.edit('خصم 5%', 6, 7)$$, '%ما استلمتش%', 'the title is kept for buyers');
select throws_like($$select pg_temp.edit('خصم 30%', 6, 7, 'شروط تانية')$$, '%ما استلمتش%', 'and the details');
select throws_like($$select pg_temp.edit('خصم 30%', 6, 3)$$, '%تمد التاريخ%', 'and it can''t end earlier');
select throws_like($$select pg_temp.edit('خصم 30%', 1, 7)$$, '%اتباع 2%', 'the number covers what was sold');
select is(pg_temp.edit('خصم 30%', 10, 9), 'published', 'more pieces and a later date are fine');
select is((select remaining from coupons where id = (select id from cp)), 8, 'two sold of ten');
update coupon_redemptions set used_at = now() where coupon_id = (select id from cp);
select is(pg_temp.edit('خصم 5%', 10, 9), 'pending', 'everybody received it: the words can change');

-- 3. Prizes ----------------------------------------------------------------------------------------
create temp table rq as select (member_submit_reward_v2('01000000301', 'كارت', 'فكة', 10, 3, 1, 59, true, 'A1', '', '', null)
  ->> 'id')::uuid as id;
create function pg_temp.edit_r(p_title text, p_points int, p_min int, p_winners int, p_codes text default 'B1') returns text
language sql as $$
  select member_edit_reward('01000000301', (select id from rq), p_title, 'فكة', p_points, p_min, p_winners, 60,
                            p_codes, '', '', null) ->> 'status';
$$;
select is(pg_temp.edit_r('كارت 50', 10, 3, 1), 'pending', 'a waiting prize can be edited');
select pg_temp.admin(true);
select admin_review_reward_request((select id from rq), true, '');
select pg_temp.admin(false);
create temp table rw as select reward_id as id from reward_requests where id = (select id from rq);
select is((select title from rewards where id = (select id from rw)), 'كارت 50', 'the edited words are published');
select is(pg_temp.edit_r('كارت 100', 12, 3, 1), 'pending', 'an edit of a live prize waits');
select is((select title from rewards where id = (select id from rw)), 'كارت 50', 'the live prize stays as it was');
select pg_temp.admin(true);
select admin_review_reward_request((select id from rq), true, '');
select pg_temp.admin(false);
select is((select title || points from rewards where id = (select id from rw)), 'كارت 10012', 'approved: changed in place');
select is((select count(*)::int from rewards where owner_phone = '01000000301'), 1, 'no second prize');
select is((select prize_codes from reward_secrets where reward_id = (select id from rw)), 'B1', 'with its new codes');

-- An edit is waiting while somebody joins: approving it must not change what they paid for.
select is(pg_temp.edit_r('حاجة تانية', 12, 3, 1), 'pending', 'one more edit');
select pg_temp.hdr(pg_temp.t('b'));
select draw_join('01000000302', (select id from rw));
select pg_temp.admin(true);
select throws_like(format('select admin_review_reward_request(%L, true, '''')', (select id from rq)),
  '%اشتركت في السحب%', 'the admin can''t approve it now');
select admin_review_reward_request((select id from rq), false, 'لا');
select pg_temp.admin(false);
select is((select title from rewards where id = (select id from rw)), 'كارت 100', 'refused: the prize goes on');
select ok(exists (select 1 from user_notifications where phone = '01000000301' and body like '%زي ما كانت%'), 'and the owner is told');
select pg_temp.hdr(pg_temp.t('a'));
select is((my_reward_requests_v2('01000000301') -> 0 ->> 'locked')::boolean, true, 'locked for the owner');
select throws_like($$select pg_temp.edit_r('كارت 100', 20, 3, 1)$$, '%اشتركت في السحب%', 'the price is kept');
select throws_like($$select pg_temp.edit_r('كارت 100', 12, 9, 1)$$, '%ماينفعش يزيد%', 'no more participants asked');
select is(pg_temp.edit_r('كارت 100', 12, 3, 2, E'C1\nC2'), 'pending', 'more winners is fine');
select pg_temp.admin(true);
select admin_review_reward_request((select id from rq), true, '');
select pg_temp.admin(false);
select is((select winners_count from draw_rounds where reward_id = (select id from rw) and status = 'open'), 2,
  'and reaches the running draw');
select is(my_reward_requests_v2('01000000301') -> 0 ->> 'codes', E'C1\nC2', 'the owner sees their codes');
select pg_temp.hdr(pg_temp.t('b'));
select throws_like($$select my_reward_requests_v2('01000000301')$$, '%', 'nobody else does');
select throws_like(format('select member_edit_reward(''01000000302'', %L, ''x'', '''', 10, 3, 1, 59, '''', '''', '''', null)', (select id from rq)),
  '%صلاحية%', 'nor edits it');

select * from finish();
rollback;

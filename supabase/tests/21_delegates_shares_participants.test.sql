-- Delegated permissions, share points, draw participants.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(24);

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
update settings set value = 'false'::jsonb where key = 'member_content_needs_approval';
select pg_temp.hdr(null);
select pg_temp.keep('adv', register_account('معلن', '01000000501', null, '1111', null));
select pg_temp.keep('buyer', register_account('مشتري', '01000000502', null, '2222', null));
select pg_temp.keep('helper', register_account('مساعد', '01000000503', null, '3333', null));
select pg_temp.keep('other', register_account('تاني', '01000000504', null, '4444', null));
update members set points = 500, can_advertise = true where phone = '01000000501';
update members set points = 500 where phone = '01000000502';

select pg_temp.hdr(pg_temp.t('adv'));
create temp table cp as select (advertiser_submit_coupon_v2('01000000501', 'كوبون', '', 10, 5, now() + interval '7 days', null) ->> 'id')::uuid as id;
select pg_temp.hdr(pg_temp.t('buyer'));
create temp table rd as select redeem_coupon('01000000502', (select id from cp)) ->> 'code' as code;

-- 1. Delegates ------------------------------------------------------------------------------------
select pg_temp.hdr(pg_temp.t('helper'));
select throws_like(format('select confirm_coupon_code(%L, %L)', '01000000503', (select code from rd)), '%صلاحية%',
  'without a permission a member cannot confirm a code');
select is((my_roles('01000000503') ->> 'delegate')::boolean, false, 'no delegate flag yet');

select pg_temp.hdr(pg_temp.t('adv'));
select throws_like(format('select advertiser_grant_delegate(%L, %L, %L)', '01000000501', '01099999999', 'deliver_coupons'),
  '%مش مسجّل%', 'only a registered member can be given the permission');
select advertiser_grant_delegate('01000000501', '01000000503', 'deliver_coupons');
select is((select count(*)::int from user_notifications where phone = '01000000503' and title like 'اتضافتلك%'), 1,
  'the helper is told');
select is(jsonb_array_length(advertiser_list_delegates('01000000501')), 1, 'the advertiser lists their helper');

select pg_temp.hdr(pg_temp.t('helper'));
select is((my_roles('01000000503') ->> 'delegate')::boolean, true, 'delegate flag is on');
select is(jsonb_array_length(delegate_coupons('01000000503')), 1, 'the helper sees the advertiser''s coupon');
select is(peek_coupon_code('01000000503', lower((select code from rd))) ->> 'phone', '01000000502',
  'scanning shows the helper who bought it');
select ok(peek_coupon_code('01000000503', (select code from rd)) ->> 'used_at' is null, 'a peek does not deliver');
select is(confirm_coupon_code('01000000503', (select code from rd)) ->> 'title', 'كوبون', 'the helper confirms the code');
select is(peek_coupon_code('01000000503', (select code from rd)) ->> 'used_at' is not null, true,
  'after delivery a scan shows it was handed over');
select is(peek_coupon_code('01000000503', (select code from rd)) ->> 'delivered_by_name', 'مساعد',
  'a scan says who handed it over');
select pg_temp.hdr(pg_temp.t('adv'));
select is(my_coupon_buyers('01000000501', (select id from cp)) -> 0 ->> 'delivered_by_name', 'مساعد',
  'the advertiser sees which helper handed it over');
select pg_temp.hdr(pg_temp.t('helper'));
select is((select count(*)::int from coupon_redemptions where used_at is not null), 1, 'it is delivered');

select pg_temp.hdr(pg_temp.t('other'));
select throws_like(format('select peek_coupon_code(%L, %L)', '01000000504', (select code from rd)), '%صلاحية%',
  'a stranger cannot see who bought a code');
select throws_like(format('select deliver_coupon(%L, %L)', '01000000504', (select id from coupon_redemptions limit 1)), '%مش لكوبوناتك%',
  'a stranger cannot deliver');

select pg_temp.hdr(pg_temp.t('adv'));
select advertiser_revoke_delegate('01000000501', '01000000503', 'deliver_coupons');
select is(jsonb_array_length(advertiser_list_delegates('01000000501')), 0, 'revoked');

select pg_temp.admin(true);
select pg_temp.hdr(null);
select admin_grant_permission('01000000504', 'deliver_coupons');
select is(jsonb_array_length(admin_list_delegates()), 1, 'the admin lists the permission');
select pg_temp.admin(false);
select pg_temp.hdr(pg_temp.t('other'));
select is(jsonb_array_length(delegate_coupons('01000000504')), 1, 'an admin-given helper covers every coupon');
select pg_temp.hdr(pg_temp.t('adv'));
select throws_like(format('select admin_grant_permission(%L, %L)', '01000000503', 'deliver_coupons'), '%صلاحية%',
  'a member cannot use the admin RPC');

-- 2. Share points ---------------------------------------------------------------------------------
select pg_temp.hdr(pg_temp.t('buyer'));
update settings set value = '3'::jsonb where key = 'points_per_share';
create temp table before as select points from members where phone = '01000000502';
select is(share_item('01000000502', 'coupon', (select id from cp)) ->> 'awarded', '3', 'the first share pays points_per_share');
select is(share_item('01000000502', 'coupon', (select id from cp)) ->> 'awarded', '0', 'sharing again pays nothing');
select is((select points - (select points from before) from members where phone = '01000000502'), 3, 'only once in the balance');

-- 3. Participants ---------------------------------------------------------------------------------
insert into rewards (title, points, sort_order, min_participants) values ('جايزة', 1, 1, 50);
update members set points = 50 where phone in ('01000000502', '01000000504');
select pg_temp.hdr(pg_temp.t('buyer'));
select draw_join('01000000502', (select id from rewards where title = 'جايزة'));
select pg_temp.hdr(pg_temp.t('other'));
select draw_join('01000000504', (select id from rewards where title = 'جايزة'));
select is(draw_participants('01000000504', (select id from draw_rounds order by created_at desc limit 1)) ->> 'total', '2',
  'any member sees the whole list');

select * from finish();
rollback;

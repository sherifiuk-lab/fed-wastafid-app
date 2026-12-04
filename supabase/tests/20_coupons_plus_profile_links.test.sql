-- Coupon governorate / daily limit / ratings / reports, profile links, promo broadcast.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(20);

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
select pg_temp.keep('a', register_account('معلن', '01000000401', null, '1111', null));
select pg_temp.keep('b', register_account('مشتري', '01000000402', null, '2222', null));
select pg_temp.keep('c', register_account('مشتري تاني', '01000000403', null, '3333', null));
update members set points = 500, can_advertise = true where phone = '01000000401';
update members set points = 500, governorate = 'أسوان' where phone = '01000000402';
update members set points = 500, governorate = 'الجيزة' where phone = '01000000403';

-- 1. Governorate ---------------------------------------------------------------------------------
select pg_temp.hdr(pg_temp.t('a'));
create temp table cp as select (advertiser_submit_coupon_v3('01000000401', 'كوبون أسوان', '', 10, 5,
  now() + interval '7 days', null, 'أسوان') ->> 'id')::uuid as id;
select is((select governorate from coupons where id = (select id from cp)), 'أسوان', 'the coupon keeps its governorate');
select is((select c ->> 'governorate' from jsonb_array_elements(coupons_feed()) c
            where c ->> 'id' = (select id::text from cp)), 'أسوان', 'the feed carries it');
select pg_temp.hdr(pg_temp.t('c'));
select throws_like(format('select redeem_coupon(%L, %L)', '01000000403', (select id from cp)),
  '%أسوان بس%', 'a member from another governorate can''t buy it');
select pg_temp.hdr(pg_temp.t('b'));
select ok(redeem_coupon('01000000402', (select id from cp)) ? 'code', 'a member from there can');

-- 2. Daily limit ---------------------------------------------------------------------------------
update settings set value = '2'::jsonb where key = 'coupon_daily_limit';
select pg_temp.hdr(pg_temp.t('a'));
create temp table cps as select (advertiser_submit_coupon('01000000401', 'كوبون ' || g, '', 10, 5,
  now() + interval '7 days') ->> 'id')::uuid as id from generate_series(1, 2) g;
select pg_temp.hdr(pg_temp.t('b'));
select redeem_coupon('01000000402', id) from cps limit 1;
select throws_like(format('select redeem_coupon(%L, %L)', '01000000402', (select id from cps offset 1 limit 1)),
  '%الأقصى%', 'a member can''t buy more than the daily limit');

-- 3. Rating --------------------------------------------------------------------------------------
select is(jsonb_array_length(my_coupons_v2('01000000402')), 2, 'my coupons list (with ids)');
select throws_like(format('select rate_coupon(%L, %L, true)', '01000000402',
    (select id from coupon_redemptions where phone = '01000000402' limit 1)),
  '%بعد ما يتسلّم%', 'rating waits for the delivery');
select pg_temp.hdr(pg_temp.t('a'));
select deliver_coupon('01000000401', (select id from coupon_redemptions where phone = '01000000402' and coupon_id = (select id from cp)));
select pg_temp.hdr(pg_temp.t('b'));
select is(rate_coupon('01000000402', (select id from coupon_redemptions where phone = '01000000402' and coupon_id = (select id from cp)), true) ->> 'ok',
  'true', 'a delivered coupon can be rated');
select throws_like(format('select rate_coupon(%L, %L, false)', '01000000402',
    (select id from coupon_redemptions where phone = '01000000402' and coupon_id = (select id from cp))),
  '%قبل كده%', 'only once');
select pg_temp.hdr(pg_temp.t('c'));
select throws_like(format('select rate_coupon(%L, %L, true)', '01000000403',
    (select id from coupon_redemptions limit 1)), '%مش بتاعك%', 'only the buyer rates');
select pg_temp.hdr(pg_temp.t('a'));
select is(my_coupon_buyers('01000000401', (select id from cp)) -> 0 ->> 'rating', '1', 'the owner sees the rating');
select is((select (r ->> 'good')::int * 10 + (r ->> 'delivered')::int
             from jsonb_array_elements(my_coupon_report('01000000401')) r where r ->> 'id' = (select id::text from cp)),
  11, 'the report counts delivered and good');
select pg_temp.admin(true);
select is((select (s ->> 'good')::int from jsonb_array_elements(admin_coupon_stats()) s where s ->> 'id' = (select id::text from cp)),
  1, 'the admin sees ratings too');
select pg_temp.admin(false);

-- 4. Profile -------------------------------------------------------------------------------------
select pg_temp.hdr(pg_temp.t('a'));
select update_my_profile_v2('01000000401', 'معلن', 'أسوان', '+20 100 000 0555', true,
  '["https://facebook.com/x", "https://facebook.com/x", "https://youtu.be/y", "https://a.io", "https://b.io", "https://c.io"]'::jsonb);
select is(my_profile('01000000401') ->> 'contact_whatsapp', '01000000555', 'the extra number is cleaned');
select is(jsonb_array_length(my_profile('01000000401') -> 'links'), 4, 'at most 4 links, no duplicates');
select throws_like($$select update_my_profile_v2('01000000401', 'معلن', '', '', false, '["ftp://x"]'::jsonb)$$,
  '%https://%', 'only web links');
select is(advertiser_profile_v2((select id from members where phone = '01000000401')) ->> 'contact_whatsapp', '',
  'a hidden number is not public');
select pg_temp.hdr(pg_temp.t('b'));
select update_my_profile_v2('01000000402', 'مشتري', 'أسوان', '', true, '[]'::jsonb);
select is((my_profile('01000000402') ->> 'hide_phone'), 'false', 'only advertisers can hide the number');

-- 5. Promo notice --------------------------------------------------------------------------------
select pg_temp.admin(true);
select ok(admin_broadcast_v2('إعلانات جديدة', 'تابع المعلن', (select id from members where phone = '01000000401')) >= 2,
  'the notice goes out');
select pg_temp.admin(false);
select is((select data -> 'promo' ->> 'link' from user_notifications
            where phone = '01000000402' and title = 'إعلانات جديدة'), 'https://facebook.com/x',
  'it carries the advertiser''s first link');

select * from finish();
rollback;

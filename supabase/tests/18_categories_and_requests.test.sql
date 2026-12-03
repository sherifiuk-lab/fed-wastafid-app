-- Ad categories and governorate, «أعلن معانا» requests, coupon permission and delivery.
-- Run with: supabase test db
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(30);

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
create function pg_temp.cat(p_name text) returns uuid language sql as $$
  select id from ad_categories where name = p_name $$;

insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000ad', 'admin@test.local');
insert into admins (user_id) values ('00000000-0000-0000-0000-0000000000ad');
update settings set value = '1'::jsonb where key = 'welcome_points';
select pg_temp.hdr(null);
select pg_temp.keep('m', register_account('سارة محمد', '01000000201', null, '1111', null));
select pg_temp.keep('b', register_account('باسم', '01000000202', null, '2222', null));
update members set points = 100 where phone in ('01000000201', '01000000202');
delete from admin_notifications;

-- 1. Categories ----------------------------------------------------------------------------------
select is((select count(*)::int from ad_categories where status = 'active'
            and name in ('شركات', 'مطاعم', 'تجار', 'دراما', 'تسويق', 'مشاهير')), 6, 'the six fixed categories');
select is((ads_feed_v3() -> 'categories' -> 0 ->> 'name'), 'شركات', 'the feed lists them in order');

-- 2. Request to become an advertiser -------------------------------------------------------------
select pg_temp.hdr(pg_temp.t('m'));
select is(my_advertiser_request('01000000201'), null, 'no request yet');
select throws_like($$select request_advertiser('01000000201', 'مطعم سارة', '0100', null, 'أكل بيتي')$$,
  '%رقم موبايل%', 'a real contact number is required');
select throws_like($$select request_advertiser('01000000201', 'مطعم سارة', '01000000201', null, '')$$,
  '%اختار فئة%', 'a category is required');
select is(request_advertiser('01000000201', ' مطعم  سارة ', '+20 112 345 6789', null, 'أكل بيتي') ->> 'status',
  'pending', 'the request is sent');
select is((select contact_phone || ' / ' || name from advertiser_requests where phone = '01000000201'),
  '01123456789 / مطعم سارة', 'number and name are cleaned up');
select throws_like($$select request_advertiser('01000000201', 'مطعم سارة', '01000000201', null, 'أكل')$$,
  '%تحت المراجعة%', 'one request at a time');
select ok(exists (select 1 from admin_notifications where title like 'طلب معلن جديد%'), 'the admin is told');
select throws_like(format('select admin_review_advertiser_request(%L, true, %L)',
                          (select id from advertiser_requests where phone = '01000000201'), ''),
  '%صلاحية%', 'members can''t approve');

select pg_temp.admin(true);
select admin_review_advertiser_request((select id from advertiser_requests where phone = '01000000201'), true, '');
select pg_temp.admin(false);
select ok((select can_advertise and name = 'مطعم سارة' from members where phone = '01000000201'),
  'approved: an advertiser, with the chosen name');
select is((select status from ad_categories where name = 'أكل بيتي'), 'active', 'the new category is live');
select is((select title from user_notifications where phone = '01000000201' and title like 'بقيت معلن%'),
  'بقيت معلن ✓', 'the member is told');
select is(my_roles('01000000201') ->> 'category_id', pg_temp.cat('أكل بيتي')::text, 'their category is remembered');
select throws_like($$select request_advertiser('01000000201', 'x y', '01000000201', null, 'أي')$$,
  '%معلن بالفعل%', 'advertisers don''t ask again');

select pg_temp.hdr(pg_temp.t('b'));
select request_advertiser('01000000202', 'باسم', '01000000202', pg_temp.cat('تجار'), '');
select pg_temp.admin(true);
select admin_review_advertiser_request((select id from advertiser_requests where phone = '01000000202'), false, 'الصور مش واضحة');
select pg_temp.admin(false);
select is(my_advertiser_request('01000000202') ->> 'status', 'rejected', 'rejected requests show as such');
select ok(not (select can_advertise from members where phone = '01000000202'), 'and give no permission');

-- 3. Ads with category and governorate -----------------------------------------------------------
update settings set value = 'true'::jsonb where key = 'member_content_needs_approval';
select pg_temp.hdr(pg_temp.t('m'));
create temp table ad1 as select advertiser_save_ad_v2('01000000201', null, 'https://www.youtube.com/watch?v=abcdefghijk',
  '', 'عرض الغدا', '', '', now() + interval '3 days', null, 'حلويات', 'الجيزة') as j;
select is((select category_id from ads where id = (select (j ->> 'id')::uuid from ad1)), pg_temp.cat('حلويات'),
  'a suggested category is saved with the ad');
select is((select status from ad_categories where name = 'حلويات'), 'pending', 'and waits for the admin');
select is((select governorate from ads where id = (select (j ->> 'id')::uuid from ad1)), 'الجيزة', 'the governorate too');
select is((my_ads_v2('01000000201') -> 0 ->> 'category_name'), 'حلويات', 'the advertiser sees it');
select pg_temp.admin(true);
update ads set status = 'published' where id = (select (j ->> 'id')::uuid from ad1);
select pg_temp.admin(false);
select is((select status from ad_categories where name = 'حلويات'), 'active', 'publishing the ad publishes the category');
select is((select a ->> 'governorate' from jsonb_array_elements(ads_feed_v3() -> 'ads') a
            where a ->> 'title' = 'عرض الغدا'), 'الجيزة', 'the feed carries the governorate');
select throws_like(format('select advertiser_save_ad_v2(%L, null, %L, %L, %L, %L, %L, now() + interval ''1 day'', %L, %L, %L)',
  '01000000201', 'https://youtu.be/abcdefghijk', '', 'x', '', '', gen_random_uuid(), '', ''),
  '%الفئة دي مش موجودة%', 'unknown categories are refused');

-- 4. Coupons: permission, buyers, delivery -------------------------------------------------------
update settings set value = 'false'::jsonb where key = 'member_content_needs_approval';
create temp table cp as select (advertiser_submit_coupon('01000000201', 'كنافة ببلاش', '', 10, 5,
  now() + interval '7 days') ->> 'id')::uuid as id;
select pg_temp.hdr(pg_temp.t('b'));
create temp table red as select redeem_coupon('01000000202', (select id from cp)) as j;
select throws_like(format('select my_coupon_buyers(%L, %L)', '01000000202', (select id from cp)),
  '%مش بتاعك%', 'only the owner sees the buyers');
select pg_temp.hdr(pg_temp.t('m'));
select is(my_coupon_buyers('01000000201', (select id from cp)) -> 0 ->> 'phone_end', '0202',
  'the owner sees the end of the buyer''s number');
select ok(deliver_coupon('01000000201', (select (my_coupon_buyers('01000000201', (select id from cp)) -> 0 ->> 'id')::uuid)) ? 'used_at',
  'the owner marks it handed over');
select throws_like(format('select admin_deliver_coupon(%L)', (select id from coupon_redemptions limit 1)),
  '%صلاحية%', 'members can''t use the admin version');
select pg_temp.admin(true);
select throws_like(format('select admin_deliver_coupon(%L)', (select id from coupon_redemptions limit 1)),
  '%اتسلّم قبل كده%', 'never twice');
select admin_set_member_roles_v2('01000000201', null, null, false);
select pg_temp.admin(false);
select throws_like($$select advertiser_submit_coupon('01000000201', 'تاني', '', 10, 5, now() + interval '7 days')$$,
  '%صلاحية نشر كوبونات%', 'the admin can take the coupon permission away');

select * from finish();
rollback;

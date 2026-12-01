-- Engagement round: advertiser rewards, streaks, leaderboard, follows, coupons, fraud signals.
-- Run with: supabase test db
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(35);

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
create function pg_temp.pts(p_phone text) returns int language sql as $$ select points from members where phone = p_phone $$;

insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000ad', 'admin@test.local');
insert into admins (user_id) values ('00000000-0000-0000-0000-0000000000ad');
select pg_temp.hdr(null);
select pg_temp.keep('adv', register_account('متجر النور', '01000000001', null, '1111', null));
select pg_temp.keep('a',   register_account('أحمد علي', '01000000002', null, '2222', null));
select pg_temp.keep('b',   register_account('بسمة حسن', '01000000003', null, '3333', null));
update members set points = 100, governorate = 'أسوان' where phone in ('01000000001', '01000000002', '01000000003');
update members set governorate = 'القاهرة' where phone = '01000000003';
select pg_temp.admin(true);
select admin_set_member_roles('01000000001', true, true);
update settings set value = 'false'::jsonb where key = 'member_content_needs_approval';
select pg_temp.admin(false);

-- 1. Advertiser rewards ---------------------------------------------------------------------
select pg_temp.hdr(pg_temp.t('adv'));
select throws_like($$select member_submit_reward('01000000001', 'مجاني', '', 2, 2, 1, 1, false, '', '')$$,
  '%أقل عدد نقاط%', 'advertiser rewards cost at least the minimum (5)');
select throws_like($$select member_submit_reward('01000000001', 'x', '', 5, 2, 1, 1, true, '', '', 'not-an-email')$$,
  '%البريد%', 'a contact e-mail must look like one');
select member_submit_reward('01000000001', 'كارت 50', '', 5, 2, 2, 1, false, '', '', 'Shop@Example.com');
select ok((select deduct_points from rewards where title = 'كارت 50'), 'points are deducted even if asked not to');
select is((select array_length(string_to_array(s.prize_codes, E'\n'), 1) from reward_secrets s
             join rewards w on w.id = s.reward_id where w.title = 'كارت 50'), 2,
  'one generated code per winner when none are given');
select ok((select s.prize_codes from reward_secrets s join rewards w on w.id = s.reward_id where w.title = 'كارت 50')
          ~ '^FW-[2-9A-Z]{4}-[2-9A-Z]{4}\nFW-[2-9A-Z]{4}-[2-9A-Z]{4}$', 'codes look like FW-XXXX-XXXX');
select is((select contact_email from rewards where title = 'كارت 50'), 'shop@example.com', 'contact e-mail kept');

select pg_temp.hdr(pg_temp.t('a'));
select draw_join('01000000002', (select id from rewards where title = 'كارت 50'));
select pg_temp.hdr(pg_temp.t('b'));
select draw_join('01000000003', (select id from rewards where title = 'كارت 50'));
update draw_rounds set draw_at = now() - interval '1 second' where reward_title = 'كارت 50' and status = 'counting';
select run_due_draws();
select pg_temp.hdr(pg_temp.t('adv'));
create temp table res as select my_reward_results('01000000001') -> 0 as j;
select is(jsonb_array_length((select j -> 'winners' from res)), 2, 'the owner sees the winners');
select ok((select j -> 'winners' -> 0 ->> 'phone' from res) in ('01000000002', '01000000003'),
  'with their full phone numbers');
select pg_temp.hdr(pg_temp.t('a'));
create temp table rnd as select id from draw_rounds where reward_title = 'كارت 50' and status = 'drawn';
select is(prize_contact((select id from rnd)) ->> 'phone', '01000000001', 'the winner sees the owner''s number');
select is(prize_contact((select id from rnd)) ->> 'email', 'shop@example.com', 'and e-mail');
select pg_temp.hdr(pg_temp.t('adv'));
select throws_like(format('select prize_contact(%L)', (select id from rnd)), '%للفايز بس%',
  'only winners get the contact');

-- 2. Daily streak ----------------------------------------------------------------------------
select pg_temp.hdr(pg_temp.t('b'));
create temp table p0 as select pg_temp.pts('01000000003') as n;
select is((daily_checkin('01000000003') ->> 'awarded')::int, 1, 'first open of the day: +1');
select is((daily_checkin('01000000003') ->> 'already')::boolean, true, 'only once a day');
select is(pg_temp.pts('01000000003') - (select n from p0), 1, 'the point is on the balance');
delete from daily_checkins where phone = '01000000003';
insert into daily_checkins (phone, day, streak) values ('01000000003', _cairo_today() - 1, 6);
create temp table day7 as select daily_checkin('01000000003') as j;
select is((select (j ->> 'streak')::int from day7), 7, 'the streak continues from yesterday');
select is((select (j ->> 'awarded')::int from day7), 6, 'day 7 adds the streak bonus (1 + 5)');

-- 3. Leaderboard ----------------------------------------------------------------------------
insert into ad_opens (ad_key, sharer_phone, device_id, ip_hash, awarded) values
  ('', '01000000002', 'dev-l-1', 'h1', 3), ('', '01000000003', 'dev-l-2', 'h2', 7);
select pg_temp.hdr(pg_temp.t('a'));
create temp table lb as select leaderboard() as j;
select is((select j -> 'top' -> 0 ->> 'name' from lb), 'بسمة', 'top of the month, first name only');
select ok((select j::text from lb) !~ '0100000000', 'no phone numbers');
select is((select (j -> 'me' ->> 'rank')::int from lb), 2, 'my own rank');
select is(jsonb_array_length(leaderboard('أسوان') -> 'top'), 1, 'filtered by governorate');

-- 4. Follows ----------------------------------------------------------------------------------
create temp table adv_id as select id from members where phone = '01000000001';
select is((follow_advertiser('01000000002', (select id from adv_id), true) ->> 'followers')::int, 1,
  'follow an advertiser');
select is((advertiser_profile((select id from adv_id)) ->> 'following')::boolean, true, 'the page knows I follow');
select ok(advertiser_profile((select id from adv_id))::text !~ '01000000001', 'the public page has no number');
select pg_temp.hdr(pg_temp.t('adv'));
create temp table up as select request_ad_upload('01000000001', 'jpg') as path;
select advertiser_save_ad('01000000001', null,
  'https://x.supabase.co/storage/v1/object/public/ads/' || (select path from up), 'image',
  'عرض الشتا', '', '', now() + interval '3 days');
select is((select count(*)::int from user_notifications where phone = '01000000002' and title = 'عرض جديد من متجر النور'), 1,
  'followers hear about a new offer');
select pg_temp.hdr(pg_temp.t('a'));
select follow_advertiser('01000000002', (select id from adv_id), false);
select is((advertiser_profile((select id from adv_id)) ->> 'followers')::int, 0, 'unfollow');

-- 5. Coupons ----------------------------------------------------------------------------------
select pg_temp.hdr(pg_temp.t('adv'));
create temp table cp as select (advertiser_submit_coupon('01000000001', 'خصم 20%', '', 10, 1,
  now() + interval '7 days') ->> 'id')::uuid as id;
select pg_temp.hdr(pg_temp.t('a'));
create temp table p1 as select pg_temp.pts('01000000002') as n;
create temp table red as select redeem_coupon('01000000002', (select id from cp)) as j;
select ok((select j ->> 'code' from red) ~ '^FW-', 'buying a coupon gives a code');
select is((select n from p1) - pg_temp.pts('01000000002'), 10, 'and costs its points');
select throws_like(format('select redeem_coupon(%L, %L)', '01000000002', (select id from cp)), '%قبل كده%',
  'once per member');
select pg_temp.hdr(pg_temp.t('b'));
select throws_like(format('select redeem_coupon(%L, %L)', '01000000003', (select id from cp)), '%خلصت%',
  'until stock runs out');
select throws_like(format('select confirm_coupon_code(%L, %L)', '01000000003', (select j ->> 'code' from red)),
  '%صلاحية نشر%', 'only advertisers confirm codes');
select pg_temp.hdr(pg_temp.t('adv'));
select is(confirm_coupon_code('01000000001', lower((select j ->> 'code' from red))) ->> 'member', 'أحمد',
  'the advertiser confirms the code at the shop');
select throws_like(format('select confirm_coupon_code(%L, %L)', '01000000001', (select j ->> 'code' from red)),
  '%اتستخدم قبل كده%', 'a code works once');
select is((my_coupon_offers('01000000001') -> 0 ->> 'used')::int, 1, 'the advertiser sees it used');

-- 6. Fraud signals ----------------------------------------------------------------------------
select throws_ok($$select admin_fraud_signals()$$, null, null, 'fraud signals are admin-only');
select pg_temp.admin(true);
select ok(admin_fraud_signals() ?& array['same_network_signups', 'unanswered_contacts', 'capped_often', 'busy_networks'],
  'the admin gets all four lists');
select pg_temp.admin(false);

select * from finish();
rollback;

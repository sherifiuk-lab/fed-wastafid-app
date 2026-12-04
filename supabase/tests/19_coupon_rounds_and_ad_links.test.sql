-- Coupon rounds, safe delete, rewards/coupons linked to an ad.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(14);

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
select pg_temp.keep('a', register_account('معلن', '01000000301', null, '1111', null));
select pg_temp.keep('b', register_account('مشتري', '01000000302', null, '2222', null));
select pg_temp.keep('c', register_account('مشتري تاني', '01000000303', null, '3333', null));
update members set points = 100, can_advertise = true, can_create_rewards = true where phone = '01000000301';
update members set points = 100 where phone in ('01000000302', '01000000303');

-- 1. Rounds --------------------------------------------------------------------------------------
select pg_temp.hdr(pg_temp.t('a'));
create temp table cp as select (advertiser_submit_coupon('01000000301', 'كوبون', '', 10, 2,
  now() + interval '7 days') ->> 'id')::uuid as id;
select pg_temp.hdr(pg_temp.t('b'));
select redeem_coupon('01000000302', (select id from cp));
select pg_temp.hdr(pg_temp.t('c'));
select redeem_coupon('01000000303', (select id from cp));

select pg_temp.admin(true);
select is((select (s ->> 'bought')::int * 10 + (s ->> 'delivered')::int
             from jsonb_array_elements(admin_coupon_stats()) s where s ->> 'id' = (select id::text from cp)),
  20, 'two bought, none delivered');
select throws_like(format('select admin_coupon_new_round(%L, 5, now() + interval ''3 days'')', (select id from cp)),
  '%ما اتسلّمش%', 'no new round while someone waits');
select throws_like(format('select admin_delete_coupon(%L)', (select id from cp)),
  '%ما اتسلّمش%', 'and no delete');
select admin_deliver_coupon(id) from coupon_redemptions where coupon_id = (select id from cp);
select throws_like(format('select admin_coupon_new_round(%L, 0, now() + interval ''3 days'')', (select id from cp)),
  '%راجع العدد%', 'quantity is checked');
select throws_like(format('select admin_coupon_new_round(%L, 5, now() - interval ''1 day'')', (select id from cp)),
  '%المستقبل%', 'the new date must be in the future');
select is(admin_coupon_new_round((select id from cp), 5, now() + interval '3 days') ->> 'round', '2',
  'all delivered: a new round starts');
select is((select quantity * 10 + remaining from coupons where id = (select id from cp)), 55, 'with the new stock');
select pg_temp.admin(false);

select pg_temp.hdr(pg_temp.t('b'));
select is((redeem_coupon('01000000302', (select id from cp)) ->> 'code') is not null, true,
  'the same member can buy again in the new round');
select is((select count(*)::int from coupon_redemptions where coupon_id = (select id from cp)), 3, 'history is kept');
select pg_temp.hdr(pg_temp.t('a'));
select is(jsonb_array_length(my_coupon_buyers('01000000301', (select id from cp))), 1,
  'the owner sees only the current round');

select pg_temp.admin(true);
select throws_like(format('select admin_coupon_new_round(%L, 5, now() + interval ''3 days'')', (select id from cp)),
  '%ما اتسلّمش%', 'the new buyer must be delivered first');
select pg_temp.admin(false);
select throws_like(format('select admin_delete_coupon(%L)', (select id from cp)), '%صلاحية%', 'members can''t delete');

-- 2. Links to an ad ------------------------------------------------------------------------------
select pg_temp.admin(true);
create temp table ad1 as select (select id from ads limit 0) as id;
select pg_temp.admin(false);
insert into ads (owner_phone, url, link, media_type, title, status, expires_at)
values ('01000000301', 'https://www.youtube.com/watch?v=abcdefghijk', '', 'video', 'إعلان ربط', 'published',
        now() + interval '3 days');
select pg_temp.hdr(pg_temp.t('a'));
create temp table cp2 as select (advertiser_submit_coupon_v2('01000000301', 'مربوط', '', 10, 5,
  now() + interval '7 days', (select id from ads where title = 'إعلان ربط')) ->> 'id')::uuid as id;
create temp table rw as select member_submit_reward_v2('01000000301', 'جايزة مربوطة', '', 10, 5, 1, 59, true, '', '',
  '', (select id from ads where title = 'إعلان ربط')) as j;
select is((select (a ->> 'coupon_id') is not null and (a ->> 'reward_id') is not null
             from jsonb_array_elements(ads_feed_v4() -> 'ads') a where a ->> 'title' = 'إعلان ربط'),
  true, 'the feed links the ad to its coupon and reward');
select throws_like(format('select advertiser_submit_coupon_v2(%L, %L, %L, 10, 5, now() + interval ''3 days'', %L)',
  '01000000301', 'x', '', gen_random_uuid()), '%مش بتاعك%', 'only your own ads can be linked');

select * from finish();
rollback;

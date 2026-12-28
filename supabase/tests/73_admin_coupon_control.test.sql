-- The admin deletes a coupon that still has waiting buyers, and hands over many codes at once.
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

select pg_temp.hdr(pg_temp.t('a'));
create temp table cp as
  select n, (advertiser_submit_coupon('01000000301', 'كوبون ' || n, '', 10, 5, now() + interval '7 days') ->> 'id')::uuid as id
    from generate_series(1, 2) n;
select pg_temp.hdr(pg_temp.t('b'));
select redeem_coupon('01000000302', id) from cp;
select pg_temp.hdr(pg_temp.t('c'));
select redeem_coupon('01000000303', id) from cp;

-- Members can do neither
select throws_like(format('select admin_delete_coupon_v2(%L, true)', (select id from cp where n = 1)),
  '%صلاحية%', 'members can''t delete');
select throws_like('select admin_deliver_coupons(array[]::uuid[])', '%صلاحية%', 'members can''t hand over in bulk');
select ok(not has_function_privilege('anon', 'public.admin_delete_coupon_v2(uuid, boolean)', 'execute')
      and not has_function_privilege('anon', 'public.admin_deliver_coupons(uuid[])', 'execute'),
  'and anon can''t even call them');

-- Hand over in bulk: one is already done, it is skipped
select pg_temp.admin(true);
select admin_deliver_coupon(id) from coupon_redemptions
 where coupon_id = (select id from cp where n = 1) and phone = '01000000302';
select is(admin_deliver_coupons((select array_agg(id) from coupon_redemptions
                                  where coupon_id = (select id from cp where n = 1))) ->> 'delivered',
  '1', 'only the waiting code is handed over');
select is((select count(*)::int from coupon_redemptions
            where coupon_id = (select id from cp where n = 1) and used_at is not null and delivered_by = 'admin'),
  2, 'both are delivered, by the admin');
select is((select count(*)::int from coupon_redemptions
            where coupon_id = (select id from cp where n = 2) and used_at is not null),
  0, 'other coupons are untouched');

-- Delete with buyers waiting: only the code not handed over is refunded
select admin_deliver_coupon(id) from coupon_redemptions
 where coupon_id = (select id from cp where n = 2) and phone = '01000000302';
select is(admin_delete_coupon_v2((select id from cp where n = 2), true),
  '{"ok": true, "waiting": 1, "refunded": 10}'::jsonb, 'deleted, and ten points went back');
select is((select points from members where phone = '01000000303'), 90, 'the waiting buyer got the points back');
select is((select points from members where phone = '01000000302'), 80, 'the one who got the coupon did not');
select is((select reason || delta from points_ledger where phone = '01000000303' order by id desc limit 1),
  'coupon10', 'the refund is in the points history');
select is((select count(*)::int from coupon_redemptions where coupon_id = (select id from cp where n = 2)),
  0, 'the codes are gone');
select throws_like(format('select admin_delete_coupon_v2(%L, true)', (select id from cp where n = 2)),
  '%مش موجود%', 'a second delete can''t refund twice');

-- Without a refund
select pg_temp.admin(false);
select pg_temp.hdr(pg_temp.t('a'));
insert into cp select 3, (advertiser_submit_coupon('01000000301', 'كوبون 3', '', 10, 5, now() + interval '7 days') ->> 'id')::uuid;
select pg_temp.hdr(pg_temp.t('b'));
select redeem_coupon('01000000302', (select id from cp where n = 3));
select pg_temp.admin(true);
select is(admin_delete_coupon_v2((select id from cp where n = 3), false) ->> 'refunded', '0', 'no refund when the admin says so');
select is((select points from members where phone = '01000000302'), 70, 'the points stay spent');

select * from finish();
rollback;

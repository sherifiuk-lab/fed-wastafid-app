-- Ad cards: my_ads_v3 and advertiser_profile_v3 carry the linked prize and coupon.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(5);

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
select pg_temp.hdr(null);
select pg_temp.keep('adv', register_account('معلن', '01000000601', null, '1111', null));
update members set can_advertise = true where phone = '01000000601';
insert into ads (url, media_type, title, description, owner_phone, status)
values ('https://cdn.test/a.jpg', 'image', 'إعلان', 'وصف', '01000000601', 'published');
insert into rewards (title, points, owner_phone, ad_id)
values ('جايزة مربوطة', 5, '01000000601', (select id from ads where owner_phone = '01000000601'));
insert into coupons (title, points_cost, quantity, remaining, owner_phone, status, ad_id, expires_at)
values ('كوبون مربوط', 5, 3, 3, '01000000601', 'published', (select id from ads where owner_phone = '01000000601'),
        now() + interval '3 days');

select pg_temp.hdr(pg_temp.t('adv'));
select is((my_ads_v3('01000000601') -> 0 ->> 'reward_id')::uuid, (select id from rewards where title = 'جايزة مربوطة'),
  'my ads carry the linked prize');
select is((my_ads_v3('01000000601') -> 0 ->> 'coupon_id')::uuid, (select id from coupons where title = 'كوبون مربوط'),
  'and the linked coupon');
select is(my_ads_v3('01000000601') -> 0 ->> 'title', 'إعلان', 'with everything my_ads_v2 had');
select is((advertiser_profile_v3((select id from members where phone = '01000000601')) -> 'ads' -> 0 ->> 'coupon_id')::uuid,
  (select id from coupons where title = 'كوبون مربوط'), 'the public page ads carry the coupon');
select is(advertiser_profile_v3(gen_random_uuid()), null, 'an unknown advertiser gives nothing');

select * from finish();
rollback;

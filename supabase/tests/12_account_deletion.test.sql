-- Members delete their own account (Google Play); the admin's delete uses the same cleanup.
-- Run with: supabase test db
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(14);

create function pg_temp.hdr(p_token text) returns void language sql as $$
  select set_config('request.headers',
                    json_build_object('x-fw-token', coalesce(p_token, ''), 'cf-connecting-ip', '9.9.9.9')::text, true);
$$;
create function pg_temp.admin(p_on boolean) returns void language sql as $$
  select set_config('request.jwt.claim.sub', case when p_on then '00000000-0000-0000-0000-0000000000ad' else '' end, true),
         set_config('request.jwt.claims',
                    case when p_on then '{"sub":"00000000-0000-0000-0000-0000000000ad","role":"authenticated"}' else '' end, true);
$$;
create temp table tok (who text primary key, token text);
create function pg_temp.t(p_who text) returns text language sql as $$ select token from tok where who = p_who $$;
-- Rows anywhere that still carry this number as the member's own data.
create function pg_temp.left_over(p_phone text) returns bigint language sql as $$
  select (select count(*) from members where phone = p_phone)
       + (select count(*) from member_sessions where phone = p_phone)
       + (select count(*) from push_tokens where phone = p_phone)
       + (select count(*) from user_notifications where phone = p_phone)
       + (select count(*) from daily_checkins where phone = p_phone)
       + (select count(*) from follows where follower_phone = p_phone or advertiser_phone = p_phone)
       + (select count(*) from coupons where owner_phone = p_phone)
       + (select count(*) from ads where owner_phone = p_phone)
       + (select count(*) from contacts where owner_phone = p_phone)
       + (select count(*) from ad_opens where sharer_phone = p_phone)
       + (select count(*) from reward_requests where owner_phone = p_phone)
       + (select count(*) from rewards where owner_phone = p_phone)
       + (select count(*) from claims where member_phone = p_phone);
$$;
-- Gives a member something in every table.
create function pg_temp.fill(p_phone text, p_other text) returns void language plpgsql as $$
begin
  insert into push_tokens (token, phone, platform) values ('tok-' || p_phone, p_phone, 'android');
  insert into user_notifications (phone, kind, title) values (p_phone, 'system', 'أهلاً');
  insert into daily_checkins (phone, day, streak) values (p_phone, current_date, 1);
  insert into follows (follower_phone, advertiser_phone) values (p_phone, p_other), (p_other, p_phone);
  insert into coupons (title, points_cost, quantity, remaining, owner_phone) values ('خصم', 5, 1, 1, p_phone);
  insert into ads (url, owner_phone) values ('https://youtu.be/dQw4w9WgXcQ', p_phone);
  insert into contacts (owner_phone, phone) values (p_phone, p_other);
  insert into ad_opens (sharer_phone, device_id, ip_hash) values (p_phone, 'd-' || p_phone, 'h');
  insert into reward_requests (owner_phone, title, points) values (p_phone, 'جايزة', 5);
  insert into rewards (title, points, owner_phone) values ('جايزة معلن', 5, p_phone);
  insert into claims (member_name, member_phone, reward_title, points) values ('س', p_phone, 'ج', 1);
end;
$$;

insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000ad', 'admin@test.local');
insert into admins (user_id) values ('00000000-0000-0000-0000-0000000000ad');
select pg_temp.hdr(null);
insert into tok select 'a', register_account('أحمد', '01000000051', null, '1111', null) ->> 'token';
insert into tok select 'b', register_account('بسمة', '01000000052', null, '2222', null) ->> 'token';
insert into tok select 'c', register_account('كريم', '01000000053', null, '3333', null) ->> 'token';
select pg_temp.fill('01000000051', '01000000052');
select pg_temp.fill('01000000053', '01000000052');
create temp table kept_reward as select id from rewards where owner_phone = '01000000051';

-- Someone else's device can't delete the account.
select pg_temp.hdr(pg_temp.t('b'));
select throws_like($$select delete_my_account('01000000051', '1111')$$, '%انتهت الجلسة%',
  'only a signed-in device of that number');
select pg_temp.hdr(null);
select throws_like($$select delete_my_account('01000000051', '1111')$$, '%انتهت الجلسة%',
  'not without a session');

select pg_temp.hdr(pg_temp.t('a'));
select is(delete_my_account('01000000051', '9999') ->> 'error', 'الكود السري غير صحيح (متبقي 4 محاولات)',
  'a wrong PIN deletes nothing');
select ok(pg_temp.left_over('01000000051') > 0, 'everything is still there');
select ok((delete_my_account('01000000051', '1111') ->> 'ok')::boolean, 'the right PIN deletes the account');
select is(pg_temp.left_over('01000000051'), 0::bigint, 'nothing of the member is left');
select ok(exists (select 1 from rewards where id = (select id from kept_reward) and owner_phone is null),
  'a reward they created stays for the people in it, without its owner');
select ok(exists (select 1 from contacts where owner_phone = '01000000053'),
  'other members'' data is untouched');
select throws_like($$select get_my_points('01000000051')$$, '%انتهت الجلسة%', 'the old session is gone');

-- Banned members may still delete their account.
select pg_temp.admin(true);
select admin_member_action('01000000052', 'ban', 3, 'تجربة');
select pg_temp.admin(false);
-- (A banned member can't sign in, so the session from before the ban is used.)
insert into member_sessions (phone, token_hash)
  select '01000000052', encode(extensions.digest('banned-token', 'sha256'), 'hex');
select pg_temp.hdr('banned-token');
select ok((delete_my_account('01000000052', '2222') ->> 'ok')::boolean, 'a banned member can delete');
select is(pg_temp.left_over('01000000052'), 0::bigint, 'and nothing is left');

-- The admin's delete uses the same cleanup.
select pg_temp.admin(true);
select admin_member_action('01000000053', 'delete');
select is(pg_temp.left_over('01000000053'), 0::bigint, 'the admin''s delete removes everything too');
select pg_temp.admin(false);

select ok(has_function_privilege('anon', 'public.delete_my_account(text, text)', 'execute')
          and not has_function_privilege('anon', 'public._erase_member(text)', 'execute')
          and not has_function_privilege('authenticated', 'public._erase_member(text)', 'execute'),
  'members can call it; the cleanup itself is private');
select throws_like($$select admin_member_action('01000000051', 'delete')$$, '%صلاحية%',
  'members can''t use the admin delete');

select * from finish();
rollback;

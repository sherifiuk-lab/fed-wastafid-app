-- Phase 1 account rules (HANDOFF §3.1): lock-out after 5 wrong PINs, banned accounts,
-- taking over a number that has no PIN, sessions. Run with: supabase test db
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(34);

-- These checks count from the old single starting point (welcome points: 16_welcome_and_waves).
update settings set value = '1'::jsonb where key = 'welcome_points';

-- Helpers -------------------------------------------------------------
create function pg_temp.use_token(p_token text) returns void language sql as $$
  select set_config('request.headers',
                    json_build_object('x-fw-token', coalesce(p_token, ''), 'cf-connecting-ip', '10.0.0.1')::text,
                    true);
$$;
create temp table tokens (who text primary key, token text);
create function pg_temp.keep(p_who text, p_payload jsonb) returns jsonb language sql as $$
  insert into tokens values (p_who, p_payload ->> 'token')
  on conflict (who) do update set token = excluded.token;
  select p_payload;
$$;
create function pg_temp.token(p_who text) returns text language sql as $$
  select token from tokens where who = p_who;
$$;

select pg_temp.use_token(null);

-- Registration --------------------------------------------------------
select ok(
  (pg_temp.keep('mona', register_account('منى علي', '01012345678', null, '1234', null))) ? 'token',
  'register_account returns a session token');
select is((select points from members where phone = '01012345678'), 1, 'a new member starts with 1 point');
select isnt((select registered_at from members where phone = '01012345678'), null, 'registered_at is set');
select is(
  (select count(*)::int from member_sessions where phone = '01012345678'), 1, 'one session stored');
select isnt(
  (select token_hash from member_sessions where phone = '01012345678'), pg_temp.token('mona'),
  'only the hash of the token is stored');
select throws_like(
  $$select register_account('x', '01012345678', null, '9999', null)$$,
  '%مسجل بالفعل%', 'a number with a PIN cannot be registered again');
select throws_like(
  $$select register_account('x', '01099999999', null, '12', null)$$,
  '%من 4 إلى 6 أرقام%', 'PIN format is enforced on the server');

-- Lock-out after 5 wrong PINs -----------------------------------------
select is(login_account('01012345678', '0000') ->> 'error',
  'الكود السري غير صحيح (متبقي 4 محاولات)', 'wrong PIN 1 shows 4 attempts left');
select is(login_account('01012345678', '0000') ->> 'error',
  'الكود السري غير صحيح (متبقي 3 محاولات)', 'wrong PIN 2');
select is(login_account('01012345678', '0000') ->> 'error',
  'الكود السري غير صحيح (متبقي 2 محاولات)', 'wrong PIN 3');
select is(login_account('01012345678', '0000') ->> 'error',
  'الكود السري غير صحيح (متبقي 1 محاولات)', 'wrong PIN 4');
select is(login_account('01012345678', '0000') ->> 'error',
  'محاولات كثيرة خاطئة، تم قفل الدخول 15 دقيقة', 'wrong PIN 5 locks the account');
select ok(
  (select locked_until between now() + interval '14 minutes' and now() + interval '16 minutes'
     from members where phone = '01012345678'),
  'locked for 15 minutes');
select alike(login_account('01012345678', '1234') ->> 'error',
  'محاولات كثيرة خاطئة، حاول بعد 15 دقيقة', 'even the right PIN is refused while locked');
select is(
  (select count(*)::int from member_sessions where phone = '01012345678'), 1,
  'no session is created while locked');

update members set locked_until = now() - interval '1 second' where phone = '01012345678';
select ok(login_account('01012345678', '1234') ? 'token', 'the right PIN works after the lock expires');
select is((select failed_logins from members where phone = '01012345678'), 0,
  'a successful login resets the counter');

-- Only the 5 newest devices stay signed in ----------------------------
select login_account('01012345678', '1234') from generate_series(1, 5);
-- All calls share one transaction (same now()); age older sessions so "newest" is well defined.
update member_sessions set created_at = created_at - interval '1 hour';
select pg_temp.keep('mona', login_account('01012345678', '1234'));
select is((select count(*)::int from member_sessions where phone = '01012345678'), 5,
  'sessions are capped at 5 per member');

-- Session checks ------------------------------------------------------
select pg_temp.use_token(pg_temp.token('mona'));
select is(get_my_points('01012345678'), 1, 'a valid session can read its own points');
select throws_ok(
  $$select get_my_points('01111111111')$$, '28000', 'انتهت الجلسة، سجّل الدخول مرة أخرى',
  'a session cannot act for another number');
select pg_temp.use_token('not-a-token');
select throws_ok(
  $$select update_my_profile('01012345678', 'x', 'القاهرة')$$, '28000', null,
  'member RPCs need a session');
select pg_temp.use_token(pg_temp.token('mona'));
select lives_ok(
  $$select update_my_profile('01012345678', 'منى', 'الجيزة')$$, 'update_my_profile with a session');
select is((select governorate from members where phone = '01012345678'), 'الجيزة', 'governorate saved');
select throws_like(
  $$select set_my_avatar('01012345678', 'https://example.com/a.png')$$, '%صيغتها غير مدعومة%',
  'avatar must be a small image data URL');

-- change_pin and logout ----------------------------------------------
select throws_like(
  $$select change_pin('01012345678', '9999', '4321')$$, '%الكود الحالي غير صحيح%',
  'change_pin needs the current PIN');
select lives_ok($$select change_pin('01012345678', '1234', '4321')$$, 'change_pin with the right PIN');
select ok(login_account('01012345678', '4321') ? 'token', 'the new PIN works');
select logout_session();
select throws_ok($$select get_my_points('01012345678')$$, '28000', null,
  'logout_session ends this device session');

-- Banned account ------------------------------------------------------
update member_sessions set created_at = created_at - interval '1 hour';
select pg_temp.keep('mona', login_account('01012345678', '4321'));
select pg_temp.use_token(pg_temp.token('mona'));
update members set banned_until = now() + interval '2 days', ban_reason = 'سبام'
 where phone = '01012345678';
select throws_like($$select get_my_points('01012345678')$$, 'حسابك موقوف مؤقتاً لحد %',
  'a banned member cannot use member RPCs');
select alike(login_account('01012345678', '4321') ->> 'error', 'حسابك موقوف مؤقتاً لحد % — سبام',
  'login tells a banned member until when and why');

-- A number without a PIN (sent to the admin by a friend) -------------
update members set banned_until = null where phone = '01012345678';
select add_members('01012345678', '[{"name":"سعيد","phone":"01022222222"}]'::jsonb);
select is(account_status('01022222222'), '{"exists": true, "has_pin": false}'::jsonb,
  'a contact-added number exists without a PIN');
select throws_like($$select login_account('01022222222', '1234')$$, '%غير مسجل%',
  'it cannot log in, it must sign up');
select ok(
  (register_account('سعيد حسن', '01022222222', null, '5555', null)) ? 'token',
  'its owner can register on it');
select is(
  (select name || '|' || invited_by from members where phone = '01022222222'),
  'سعيد حسن|منى (01012345678)', 'registration keeps who sent the number');

select * from finish();
rollback;

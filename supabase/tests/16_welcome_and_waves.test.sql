-- 100 welcome points on the first registration; new-ad notifications in waves.
-- Run with: supabase test db
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(13);

select set_config('request.headers', '{"cf-connecting-ip":"9.9.9.9"}', true);

-- 1. Welcome points ---------------------------------------------------------------------------
select register_account('جديد', '01000000091', null, '1111', null);
select is((select points from members where phone = '01000000091'), 100, 'a new member starts with 100 points');
select is((select title from user_notifications where phone = '01000000091' and kind = 'points'),
  '🎁 هدية التسجيل: +100 نقطة', 'and is told so');

-- A number already in someone's tree registers later: also 100.
insert into members (name, phone, invited_by) values ('من شجرة', '01000000092', 'عضو (01000000091)');
select is((select points from members where phone = '01000000092'), 1, 'numbers in a tree are not members yet');
select register_account('من شجرة', '01000000092', null, '2222', null);
select is((select points from members where phone = '01000000092'), 100, 'their first registration gives 100');

-- Only the first time.
update members set points = 40 where phone = '01000000091';
update members set pin_hash = extensions.crypt('9999', extensions.gen_salt('bf', 4)) where phone = '01000000091';
select is((select points from members where phone = '01000000091'), 40, 'changing the PIN later gives nothing');

update settings set value = '250'::jsonb where key = 'welcome_points';
select register_account('تالت', '01000000093', null, '3333', null);
select is((select points from members where phone = '01000000093'), 250, 'the admin sets the amount');

-- 2. Waves ---------------------------------------------------------------------------------------
delete from user_notifications;
insert into members (name, phone, pin_hash)
select 'مسجل ' || g, '0151' || lpad(g::text, 7, '0'), 'x' from generate_series(1, 1250) g;
insert into ads (url, title, status) values ('https://youtu.be/dQw4w9WgXcQ', 'موجات', 'published');
create temp table w as
  select phone, extract(epoch from push_at - created_at) as delay
    from user_notifications where kind = 'ad_new';
select is((select count(*) from w where delay < 1), 100::bigint, 'the first 100 hear at once');
select is((select count(*) from w where delay between 14 and 16), 1000::bigint, 'the next 1000 after 15 seconds');
select ok((select count(*) from w where delay between 29 and 31) > 0, 'the next ones after 30 seconds');
select ok((select max(delay) from w) <= 31, 'below 5000 members everyone is reached within 75 seconds');

-- The most recently active members are in the first wave.
insert into member_sessions (token_hash, phone, last_used) values ('h-active', '01510001250', now());
delete from user_notifications;
insert into ads (url, title, status) values ('https://youtu.be/dQw4w9WgXcQ', 'موجة تانية', 'published');
select ok((select push_at - created_at < interval '1 second' from user_notifications
            where kind = 'ad_new' and phone = '01510001250'),
  'a member active just now is in the first wave');

-- 3. Unread count for the app icon (push-dispatch only)
select is((select unread from push_unread_counts(array['01000000093']) ), 1::bigint,
  'unread notifications per member');
select ok(not has_function_privilege('anon', 'public.push_unread_counts(text[])', 'execute'),
  'only the push sender can read the counts');

select * from finish();
rollback;

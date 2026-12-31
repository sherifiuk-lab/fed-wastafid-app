-- Which notifications reach the phone, and new ads told to everyone. Run with: supabase test db
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(12);
-- Whatever the hour these run at.
update settings set value = '0'::jsonb where key = 'push_quiet_default';

-- These checks count from the old single starting point (welcome points: 16_welcome_and_waves).
update settings set value = '1'::jsonb where key = 'welcome_points';

create function pg_temp.hdr(p_token text) returns void language sql as $$
  select set_config('request.headers',
                    json_build_object('x-fw-token', coalesce(p_token, ''), 'cf-connecting-ip', '9.9.9.9')::text, true);
$$;
create function pg_temp.pushed(p_phone text, p_kind text) returns bigint language sql as $$
  select count(*) from user_notifications where phone = p_phone and kind = p_kind and push;
$$;

select pg_temp.hdr(null);
select register_account('أحمد', '01000000061', null, '1111', null);
select register_account('بسمة', '01000000062', null, '2222', null);
select register_account('متجر', '01000000063', null, '3333', null);
insert into members (name, phone) values ('رقم في شجرة', '01000000064');   -- never registered
insert into follows (follower_phone, advertiser_phone) values ('01000000062', '01000000063');

-- Points stay in the app: the day's message tells them (20270310000000_push_everyone.sql).
select _notify('01000000061', 'points', '+1 نقطة', 'حد فتح رابطك');
select _notify('01000000061', 'points', '+1 نقطة', 'حد فتح رابطك');
select is(pg_temp.pushed('01000000061', 'points'), 0::bigint, 'points do not ring');
select is((select count(*) from user_notifications where phone = '01000000061' and kind = 'points'),
  2::bigint, 'and every one is still in the app');
update user_notifications set created_at = now() - interval '31 minutes'
 where phone = '01000000061' and kind = 'points';
select _notify('01000000061', 'points', '+1 نقطة', 'حد فتح رابطك');
select is(pg_temp.pushed('01000000061', 'points'), 0::bigint, 'nor later');

select _notify('01000000061', 'draw_join', 'دخلت السحب', '');
select is(pg_temp.pushed('01000000061', 'draw_join'), 0::bigint, 'joining a draw stays in the app');
select _notify('01000000061', 'draw_refund', 'رجعتلك نقاطك', '');
select _notify('01000000061', 'system', 'عرض جديد', '');
select is(pg_temp.pushed('01000000061', 'draw_refund') + pg_temp.pushed('01000000061', 'system'),
  2::bigint, 'refunds and system messages ring');
select _notify('01000000061', 'draw_win', 'كسبت', '', '{}'::jsonb, true);
select is(pg_temp.pushed('01000000061', 'draw_win'), 1::bigint, 'wins still ring');

-- A new admin ad: every registered member, once.
insert into ads (url, title, status) values ('https://youtu.be/dQw4w9WgXcQ', 'خصم الشتا', 'published');
select is((select count(*) from user_notifications where kind = 'ad_new'), 3::bigint,
  'every registered member hears about a new ad');
select ok(not exists (select 1 from user_notifications where kind = 'ad_new' and phone = '01000000064'),
  'numbers that never registered are not told');
select is((select body from user_notifications where kind = 'ad_new' and phone = '01000000061'),
  'خصم الشتا', 'the message is the ad title');

-- Ads wait for the day's message too.
insert into ads (url, title, status) values ('https://youtu.be/dQw4w9WgXcQ', 'تاني', 'published');
select is(pg_temp.pushed('01000000061', 'ad_new'), 0::bigint, 'new ads do not ring');

-- An advertiser's ad waiting for review: nothing until it is approved; followers aren't told twice.
insert into ads (url, title, status, owner_phone)
values ('https://youtu.be/dQw4w9WgXcQ', 'من المتجر', 'pending', '01000000063');
select is((select count(*) from user_notifications where body = 'من المتجر'), 0::bigint,
  'a pending ad tells nobody');
update ads set status = 'published' where title = 'من المتجر';
select is((select array_agg(phone order by phone) from user_notifications
            where kind = 'ad_new' and body = 'من المتجر'),
  array['01000000061'],
  'once approved: everyone except its advertiser and their followers (who get «عرض جديد من»)');

select * from finish();
rollback;

-- Lighter traffic: ads feed without repeated photos, online by heartbeat, spread push.
-- Run with: supabase test db
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(18);

create function pg_temp.hdr(p_token text) returns void language sql as $$
  select set_config('request.headers',
                    json_build_object('x-fw-token', coalesce(p_token, ''), 'cf-connecting-ip', '9.9.9.9')::text, true);
$$;

select pg_temp.hdr(null);
select register_account('معلن أ', '01000000081', null, '1111', null);
select register_account('معلن ب', '01000000082', null, '2222', null);
select register_account('عضو', '01000000083', null, '3333', null);
update members set avatar = 'data:image/jpeg;base64,AAAA' where phone = '01000000081';
insert into ads (url, title, status) values ('https://youtu.be/dQw4w9WgXcQ', 'من الإدارة', 'published');
insert into ads (url, title, status, owner_phone) values
  ('https://youtu.be/dQw4w9WgXcQ', 'إعلان ١', 'published', '01000000081'),
  ('https://youtu.be/dQw4w9WgXcQ', 'إعلان ٢', 'published', '01000000081'),
  ('https://youtu.be/dQw4w9WgXcQ', 'إعلان ب', 'published', '01000000082'),
  ('https://youtu.be/dQw4w9WgXcQ', 'مستني', 'pending', '01000000083');

-- 1. Feed without the photo --------------------------------------------------------------
select is(jsonb_array_length(ads_feed_v2()), 4, 'the same live ads as ads_feed');
select is(jsonb_array_length(ads_feed_v2()), jsonb_array_length(ads_feed()), 'both feeds agree');
select ok(not exists (select 1 from jsonb_array_elements(ads_feed_v2()) a
                       where a -> 'advertiser' ? 'avatar'), 'v2 never repeats the photo');
select ok((select (a -> 'advertiser' ->> 'has_avatar')::boolean
             from jsonb_array_elements(ads_feed_v2()) a where a ->> 'title' = 'إعلان ١'),
  'but says there is one');
select ok(not (select (a -> 'advertiser' ->> 'has_avatar')::boolean
             from jsonb_array_elements(ads_feed_v2()) a where a ->> 'title' = 'إعلان ب'),
  'and when there is none');
select ok((select a -> 'advertiser' = 'null'::jsonb
             from jsonb_array_elements(ads_feed_v2()) a where a ->> 'title' = 'من الإدارة'),
  'the admin''s own ads have no advertiser');
select ok(exists (select 1 from jsonb_array_elements(ads_feed()) a where a -> 'advertiser' ? 'avatar'),
  'the old feed is untouched for old apps');

-- 2. Photos once per advertiser ------------------------------------------------------------
select is(advertiser_avatars(array[(select id from members where phone = '01000000081')]) ->> (select id::text from members where phone = '01000000081'),
  'data:image/jpeg;base64,AAAA', 'the photo comes back by advertiser id');
select is(advertiser_avatars(array[(select id from members where phone = '01000000082')]), '{}'::jsonb,
  'advertisers without a photo are left out');
update members set avatar = 'data:image/jpeg;base64,BBBB' where phone = '01000000083';
select is(advertiser_avatars(array[(select id from members where phone = '01000000083')]), '{}'::jsonb,
  'members without a live ad are never exposed');
select is(advertiser_avatars(null), '{}'::jsonb, 'null is fine');

-- 3. Online by heartbeat ---------------------------------------------------------------------
select ping_online('device-aaaa-1111');
select ping_online('device-bbbb-2222');
select ping_online('device-aaaa-1111');
select ping_online('x');
select ping_online('bad id with spaces!');
select is((community_stats() ->> 'online')::int, 2, 'two devices, a repeated one counts once, bad ids ignored');
update online_devices set seen_at = now() - interval '3 minutes' where device_id = 'device-bbbb-2222';
select is((community_stats() ->> 'online')::int, 1, 'a device silent for 3 minutes is no longer online');

-- 4. A new ad's push is spread over 2 minutes -------------------------------------------------
delete from user_notifications;
insert into members (name, phone, pin_hash)
select 'مسجل ' || g, '0150' || lpad(g::text, 7, '0'), 'x' from generate_series(1, 40) g;
insert into ads (url, title, status) values ('https://youtu.be/dQw4w9WgXcQ', 'إعلان جديد للكل', 'published');
select ok((select bool_and(push_at >= now() and push_at <= now() + interval '2 minutes 1 second')
             from user_notifications where kind = 'ad_new' and push),
  'every new-ad push is due within 2 minutes');
select ok((select max(push_at) - min(push_at) < interval '1 second'
             from user_notifications where kind = 'ad_new' and push),
  'up to 100 members all hear at once (waves: 16_welcome_and_waves)');
select ok(not exists (select 1 from user_notifications where kind <> 'ad_new' and push_at is not null),
  'only new ads are delayed');
insert into user_notifications (phone, kind, title, push) values ('01000000083', 'draw_win', 'كسبت', true);
select is((select push_at from user_notifications where kind = 'draw_win'), null::timestamptz,
  'wins and countdowns are still sent at once');

select ok(has_function_privilege('anon', 'public.ads_feed_v2()', 'execute')
          and has_function_privilege('anon', 'public.advertiser_avatars(uuid[])', 'execute')
          and has_function_privilege('anon', 'public.ping_online(text)', 'execute')
          and not has_function_privilege('anon', 'public._push_policy()', 'execute'),
  'visitors can use the new read functions; the trigger function is private');

select * from finish();
rollback;

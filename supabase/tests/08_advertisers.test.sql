-- Advertisers, reward creators, live counters and views. Run with: supabase test db
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(34);

-- These checks count from the old single starting point (welcome points: 16_welcome_and_waves).
update settings set value = '1'::jsonb where key = 'welcome_points';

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
create function pg_temp.keep(p_who text, p_payload jsonb) returns void language sql as $$
  insert into tok values (p_who, p_payload ->> 'token') on conflict (who) do update set token = excluded.token;
$$;
create function pg_temp.t(p_who text) returns text language sql as $$ select token from tok where who = p_who $$;

insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000ad', 'admin@test.local');
insert into admins (user_id) values ('00000000-0000-0000-0000-0000000000ad');

-- Counters ------------------------------------------------------------------------------
create temp table c0 as select * from community_counters where id = 1;
select pg_temp.hdr(null);
select pg_temp.keep('adv', register_account('معلن النور', '01000000001', null, '1111', null));
select pg_temp.keep('mem', register_account('منى', '01000000002', null, '2222', null));
insert into members (name, phone) values ('جهة اتصال', '01000000003');
update members set governorate = 'أسوان' where phone = '01000000001';
select is((select members - (select members from c0) from community_counters), 3::bigint,
  'members counter follows new numbers');
select is((select registered - (select registered from c0) from community_counters), 2::bigint,
  'registered counter follows accounts with a PIN');
select record_visit();
select record_visit();
select is((community_stats() ->> 'visitors')::bigint - (select visits from c0), 2::bigint,
  'every app open adds a visit (refresh included)');
select ok(has_function_privilege('anon', 'public.record_visit()', 'execute'), 'visitors record their visit');

-- Roles -----------------------------------------------------------------------------------
select pg_temp.hdr(pg_temp.t('adv'));
select is(my_roles('01000000001') ->> 'advertiser', 'false', 'no roles by default');
select throws_like($$select request_ad_upload('01000000001', 'jpg')$$, '%صلاحية نشر%',
  'a member without the role cannot upload');
select throws_ok($$select admin_set_member_roles('01000000001', true, true)$$, null, null,
  'only the admin grants roles');
select pg_temp.admin(true);
select is(admin_set_member_roles('01000000001', true, null), '{"advertiser": true, "rewards": false}'::jsonb,
  'admin grants the advertiser role');
select admin_set_member_roles('01000000002', null, true);
select pg_temp.admin(false);
select pg_temp.hdr(pg_temp.t('adv'));
select is(my_roles('01000000001') ->> 'advertiser', 'true', 'the member sees their role');
select is(my_roles('01000000001') ->> 'needs_approval', 'true', 'member content needs approval by default');

-- Upload tickets --------------------------------------------------------------------------
create temp table up as select request_ad_upload('01000000001', 'mp4') as path;
select ok((select path from up) ~ '^members/[0-9a-f-]{36}\.mp4$', 'a one-time path under members/');
select ok(_upload_ticket_ok((select path from up)), 'the storage policy accepts that path');
select ok(not _upload_ticket_ok('members/someone-else.mp4'), 'and nothing else');
select throws_like($$select request_ad_upload('01000000001', 'exe')$$, '%غير مدعوم%', 'only images and videos');

-- Advertiser ads ---------------------------------------------------------------------------
select throws_like(format($$select advertiser_save_ad('01000000001', null,
    'https://x.supabase.co/storage/v1/object/public/ads/%s', 'video', 'عرض', '', '', null)$$,
    (select path from up)), '%تاريخ انتهاء%', 'advertisers must set an end date');
select throws_like($$select advertiser_save_ad('01000000001', null,
    'https://evil.example/x.mp4', 'video', 'عرض', '', '', now() + interval '3 days')$$,
    '%ارفع صورة%', 'only their own uploads or YouTube');
create temp table saved as select advertiser_save_ad('01000000001', null,
  'https://x.supabase.co/storage/v1/object/public/ads/' || (select path from up), 'video',
  'عرض الشحن', 'خصم كبير', 'https://store.example/', now() + interval '3 days') as j;
select is((select j ->> 'status' from saved), 'pending', 'it waits for the admin');
select is(jsonb_array_length(ads_feed()) , (select count(*)::int from ads where status = 'published'
  and (expires_at is null or expires_at > now())), 'pending ads stay out of the feed');
select ok(exists (select 1 from admin_notifications where title = 'إعلان مستني موافقتك'), 'the admin is told');

select pg_temp.admin(true);
update ads set status = 'published' where id = (select (j ->> 'id')::uuid from saved);
select pg_temp.admin(false);
select is((select title from user_notifications where phone = '01000000001' order by created_at desc limit 1),
  'اتنشر إعلانك ✓', 'the advertiser hears it was approved');
create temp table feed_item as
  select x from jsonb_array_elements(ads_feed()) x where x ->> 'id' = (select j ->> 'id' from saved);
select is((select x -> 'advertiser' ->> 'name' from feed_item), 'معلن النور', 'the feed names the advertiser');
select is((select x -> 'advertiser' ->> 'governorate' from feed_item), 'أسوان', 'and their governorate');
select ok((select (x ->> 'advertiser') is null from jsonb_array_elements(ads_feed()) x
             where x ->> 'id' <> (select j ->> 'id' from saved) limit 1) is not false,
  'admin ads have no advertiser');

select record_ad_view((select (j ->> 'id')::uuid from saved));
select record_ad_view((select (j ->> 'id')::uuid from saved));
select is((select views from ad_stats where ad_id = (select (j ->> 'id')::uuid from saved)), 2::bigint,
  'every view counts');
select is((my_ads('01000000001') -> 0 ->> 'views')::int, 2, 'the advertiser sees their views');
select pg_temp.hdr(pg_temp.t('mem'));
select throws_like(format($$select advertiser_delete_ad('01000000002', %L)$$, (select j ->> 'id' from saved)),
  '%مش بتاعك%', 'nobody else can delete it');

-- Reward creators --------------------------------------------------------------------------
select throws_like($$select member_submit_reward('01000000002', '', '', 5, 3, 1, 59, true, '', '')$$,
  '%اسم الجايزة%', 'a reward needs a name');
create temp table rq as select member_submit_reward('01000000002', 'كارت 50', 'من منى', 5, 3, 1, 90, true,
  'CODE-A', '') as j;
select is((select j ->> 'status' from rq), 'pending', 'member rewards wait for the admin');
select ok(not exists (select 1 from rewards where title = 'كارت 50'), 'and are not in the draws yet');
select pg_temp.hdr(pg_temp.t('adv'));
select throws_like($$select member_submit_reward('01000000001', 'x', '', 5, 3, 1, 59, true, '', '')$$,
  '%صلاحية إنشاء جوايز%', 'only members with the role');

select pg_temp.admin(true);
select admin_review_reward_request((select (j ->> 'id')::uuid from rq), true, '');
select pg_temp.admin(false);
select is((select owner_phone from rewards where title = 'كارت 50'), '01000000002', 'approved: a real reward, with its owner');
select is((select countdown_minutes from rewards where title = 'كارت 50'), 90, 'with the member''s settings');
select is((select prize_codes from reward_secrets s join rewards w on w.id = s.reward_id where w.title = 'كارت 50'),
  'CODE-A', 'and the prize codes kept secret');
select ok(exists (select 1 from user_notifications
                   where phone = '01000000002' and title = 'جايزتك اتنشرت ✓'), 'the creator is told');

select * from finish();
rollback;

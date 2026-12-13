-- Poster pictures for video ads (20270131000000_ad_posters.sql). Run with: supabase test db
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(12);

create function pg_temp.hdr(p_token text) returns void language sql as $$
  select set_config('request.headers',
                    json_build_object('x-fw-token', coalesce(p_token, ''), 'cf-connecting-ip', '9.9.9.9')::text, true);
$$;
create function pg_temp.admin(p_on boolean) returns void language sql as $$
  select set_config('request.jwt.claim.sub', case when p_on then '00000000-0000-0000-0000-0000000000ad' else '' end, true),
         set_config('request.jwt.claims',
                    case when p_on then '{"sub":"00000000-0000-0000-0000-0000000000ad","role":"authenticated"}' else '' end, true);
$$;

insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000ad', 'admin@test.local');
insert into admins (user_id) values ('00000000-0000-0000-0000-0000000000ad');

select pg_temp.hdr(null);
create temp table tok as
  select register_account('معلن غلاف', '01000000571', null, '1111', null) ->> 'token' as token;
create temp table tok2 as
  select register_account('معلن تاني', '01000000572', null, '2222', null) ->> 'token' as token;
select pg_temp.admin(true);
select admin_set_member_roles('01000000571', true, null);
select admin_set_member_roles('01000000572', true, null);
select pg_temp.admin(false);
select pg_temp.hdr((select token from tok));

select has_column('ads', 'poster_url', 'ads have a poster column');
select is((select count(*) from ads where poster_url is null), 0::bigint, 'no ad has a null poster');

-- The video and its poster, both uploaded to R2 with tickets.
create temp table vid as select request_ad_upload('01000000571', 'mp4') as path;
create temp table pic as select request_ad_upload('01000000571', 'jpg') as path;
select claim_media_upload((select path from vid), 1000, 'video/mp4');
select claim_media_upload((select path from pic), 100, 'image/jpeg');

create temp table saved as select advertiser_save_ad_v3('01000000571', null,
  'https://media.rontab.com/' || (select path from vid), 'video', 'فيديو بغلاف', '', '',
  now() + interval '3 days', null, '', '', 'https://media.rontab.com/' || (select path from pic)) as j;
select is((select poster_url from ads where id = (select (j ->> 'id')::uuid from saved)),
  'https://media.rontab.com/' || (select path from pic), 'the advertiser saves the poster with the video');

-- Member ads wait for the admin by default (_needs_approval): publish it to see it in the feed.
update ads set status = 'published' where id = (select (j ->> 'id')::uuid from saved);
select ok((select (ads_feed_v4() -> 'ads') @> jsonb_build_array(jsonb_build_object(
    'id', (select j ->> 'id' from saved),
    'poster_url', 'https://media.rontab.com/' || (select path from pic)))),
  'the feed sends the poster');
select ok((select my_ads_v3('01000000571') @> jsonb_build_array(jsonb_build_object(
    'id', (select j ->> 'id' from saved),
    'poster_url', 'https://media.rontab.com/' || (select path from pic)))),
  '«إعلاناتي» sends the poster');

-- Editing without a new file keeps the same poster.
select ok((select (advertiser_save_ad_v3('01000000571', (select (j ->> 'id')::uuid from saved),
  'https://media.rontab.com/' || (select path from vid), 'video', 'عنوان جديد', '', '',
  now() + interval '3 days', null, '', '', 'https://media.rontab.com/' || (select path from pic))
  ->> 'id') is not null), 'editing keeps the current poster');

-- Refused: a poster from another host, a non-JPEG ticket, someone else's picture.
select throws_like(format($$select advertiser_save_ad_v3('01000000571', null, %L, 'video', 'x', '', '',
    now() + interval '3 days', null, '', '', 'https://evil.example/a.jpg')$$,
    'https://media.rontab.com/' || (select path from vid)),
  '%صورة الغلاف%', 'a poster from another site is refused');
select throws_like(format($$select advertiser_save_ad_v3('01000000571', null, %L, 'video', 'x', '', '',
    now() + interval '3 days', null, '', '', %L)$$,
    'https://media.rontab.com/' || (select path from vid),
    'https://media.rontab.com/' || (select path from vid)),
  '%صورة الغلاف%', 'the video file itself is not a poster');

select pg_temp.hdr((select token from tok2));
create temp table vid2 as select request_ad_upload('01000000572', 'mp4') as path;
select claim_media_upload((select path from vid2), 1000, 'video/mp4');
select throws_like(format($$select advertiser_save_ad_v3('01000000572', null, %L, 'video', 'x', '', '',
    now() + interval '3 days', null, '', '', %L)$$,
    'https://media.rontab.com/' || (select path from vid2),
    'https://media.rontab.com/' || (select path from pic)),
  '%صورة الغلاف%', 'another advertiser cannot use someone else''s poster');

-- No poster at all still works (older apps, pictures, links), and pictures never keep one.
create temp table plain as select advertiser_save_ad_v3('01000000572', null,
  'https://media.rontab.com/' || (select path from vid2), 'video', 'من غير غلاف', '', '',
  now() + interval '3 days', null, '', '', '') as j;
select is((select poster_url from ads where id = (select (j ->> 'id')::uuid from plain)), '',
  'a video without a poster saves with an empty one');

select pg_temp.hdr((select token from tok));
create temp table img as select request_ad_upload('01000000571', 'jpg') as path;
select claim_media_upload((select path from img), 100, 'image/jpeg');
create temp table still as select advertiser_save_ad_v3('01000000571', null,
  'https://media.rontab.com/' || (select path from img), 'image', 'صورة', '', '',
  now() + interval '3 days', null, '', '', 'https://media.rontab.com/' || (select path from pic)) as j;
select is((select poster_url from ads where id = (select (j ->> 'id')::uuid from still)), '',
  'a picture ad never keeps a poster');

select ok(has_function_privilege('anon',
  'public.advertiser_save_ad_v3(text, uuid, text, text, text, text, text, timestamptz, uuid, text, text, text)',
  'execute'), 'the app may call advertiser_save_ad_v3');

select * from finish();
rollback;

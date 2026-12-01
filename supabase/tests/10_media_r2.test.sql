-- Ad files on Cloudflare R2: tickets claimed by the upload endpoint. Run with: supabase test db
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(19);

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
  select register_account('معلن R2', '01000000031', null, '1111', null) ->> 'token' as token;
select pg_temp.admin(true);
select admin_set_member_roles('01000000031', true, null);
select pg_temp.admin(false);
select pg_temp.hdr((select token from tok));

select is(_media_base(), 'https://media.rontab.com', 'R2 address defaults to media.rontab.com');

-- Claiming a ticket -------------------------------------------------------------------------
create temp table up as select request_ad_upload('01000000031', 'mp4') as path;
select throws_like($$select claim_media_upload('members/' || gen_random_uuid() || '.mp4', 100, 'video/mp4')$$,
  '%إذن الرفع انتهى%', 'a path without a ticket is refused');
select throws_like(format($$select claim_media_upload(%L, 52428801, 'video/mp4')$$, (select path from up)),
  '%50 ميجا%', 'files over 50 MB are refused');
select throws_like(format($$select claim_media_upload(%L, 100, 'text/html')$$, (select path from up)),
  '%غير مدعوم%', 'only images and videos');
select throws_like($$select claim_media_upload('../secret.mp4', 100, 'video/mp4')$$,
  '%مسار الملف%', 'odd paths are refused');

-- Save before the upload: the R2 address is not accepted yet.
select throws_like(format($$select advertiser_save_ad('01000000031', null, %L, 'video', 'عرض',
    '', '', now() + interval '3 days')$$, 'https://media.rontab.com/' || (select path from up)),
  '%ارفع صورة%', 'an R2 address counts only after the file was stored');

select ok(claim_media_upload((select path from up), 1234, 'video/mp4'), 'the endpoint claims a fresh ticket');
select is((select bytes from ad_upload_tickets where path = (select path from up)), 1234::bigint,
  'size is recorded');
select throws_like(format($$select claim_media_upload(%L, 1234, 'video/mp4')$$, (select path from up)),
  '%إذن الرفع انتهى%', 'a ticket works once');

create temp table old as select request_ad_upload('01000000031', 'jpg') as path;
update ad_upload_tickets set created_at = now() - interval '2 hours' where path = (select path from old);
select throws_like(format($$select claim_media_upload(%L, 10, 'image/jpeg')$$, (select path from old)),
  '%إذن الرفع انتهى%', 'tickets older than an hour are refused');

-- Saving the ad with the R2 address -----------------------------------------------------------
select throws_like(format($$select advertiser_save_ad('01000000031', null, %L, 'video', 'عرض',
    '', '', now() + interval '3 days')$$, 'https://evil.example/' || (select path from up)),
  '%ارفع صورة%', 'the same path on another host is refused');
create temp table saved as select advertiser_save_ad('01000000031', null,
  'https://media.rontab.com/' || (select path from up), 'video', 'عرض R2', '', '',
  now() + interval '3 days') as j;
select ok((select (j ->> 'id') is not null from saved), 'the advertiser saves the ad with the R2 address');
select is((select url from ads where id = (select (j ->> 'id')::uuid from saved)),
  'https://media.rontab.com/' || (select path from up), 'the ad points to R2');

-- Another advertiser cannot reuse that file.
select pg_temp.hdr(null);
create temp table tok2 as
  select register_account('معلن تاني', '01000000032', null, '2222', null) ->> 'token' as token;
select pg_temp.admin(true);
select admin_set_member_roles('01000000032', true, null);
select pg_temp.admin(false);
select pg_temp.hdr((select token from tok2));
select throws_like(format($$select advertiser_save_ad('01000000032', null, %L, 'video', 'سرقة',
    '', '', now() + interval '3 days')$$, 'https://media.rontab.com/' || (select path from up)),
  '%ارفع صورة%', 'another advertiser cannot use someone else''s file');

-- Supabase Storage uploads keep working.
create temp table up2 as select request_ad_upload('01000000032', 'jpg') as path;
select ok((select (advertiser_save_ad('01000000032', null,
  'https://x.supabase.co/storage/v1/object/public/ads/' || (select path from up2), 'image', 'صورة', '', '',
  now() + interval '3 days') ->> 'id') is not null), 'Supabase Storage addresses are still accepted');

-- Admin tickets ---------------------------------------------------------------------------------
select throws_ok($$select admin_request_upload('png')$$, null, null, 'members cannot get admin tickets');
select pg_temp.admin(true);
create temp table aup as select admin_request_upload('png') as path;
select ok((select path from aup) ~ '^admin/[0-9a-f-]{36}\.png$', 'admins get a one-time path under admin/');
select ok(claim_media_upload((select path from aup), 99, 'image/png'), 'and the endpoint accepts it');

-- Privileges ------------------------------------------------------------------------------------
select ok(has_function_privilege('anon', 'public.claim_media_upload(text, bigint, text)', 'execute')
          and not has_function_privilege('anon', 'public.admin_request_upload(text)', 'execute')
          and not has_function_privilege('anon', 'public._media_base()', 'execute'),
  'the endpoint (anon) can claim; admin tickets and the helper are not public');

select * from finish();
rollback;

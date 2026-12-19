-- Profile photos as files (20270214000000_avatar_files.sql). Run with: supabase test db
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(11);

create function pg_temp.hdr(p_token text) returns void language sql as $$
  select set_config('request.headers',
                    json_build_object('x-fw-token', coalesce(p_token, ''), 'cf-connecting-ip', '9.9.9.9')::text, true);
$$;
create temp table tok (who text primary key, token text);
select pg_temp.hdr(null);
insert into tok select 'a', register_account('صورة أولى', '01000000651', null, '1111', null) ->> 'token';
insert into tok select 'b', register_account('صورة تانية', '01000000652', null, '2222', null) ->> 'token';
create function pg_temp.as_(p_who text) returns void language sql as $$
  select pg_temp.hdr((select token from tok where who = p_who)) $$;

-- An old base64 photo: the app is told to move it.
update members set avatar = 'data:image/jpeg;base64,AAAA', avatar_hd = 'data:image/jpeg;base64,BBBB'
 where phone = '01000000651';
select pg_temp.as_('a');
select is(my_photo_data('01000000651') ->> 'big', 'data:image/jpeg;base64,BBBB', 'the old copies come back to move');
select throws_like($$select my_photo_data('01000000652')$$, '%الجلسة%', 'only my own');

create temp table up as
  select request_avatar_upload('01000000651', 'webp') as small,
         request_avatar_upload('01000000651', 'webp') as big;
select matches((select small from up), '^members/[0-9a-f-]{36}\.webp$', 'a WebP path');
select throws_like($$select request_avatar_upload('01000000651', 'mp4')$$, '%غير مدعوم%', 'pictures only');
select throws_like(
  $$select set_my_avatar_v3('01000000651', 'https://media.rontab.com/' || (select small from up))$$,
  '%ماوصلتش%', 'a file that never arrived is refused');
select claim_media_upload((select small from up), 3000, 'image/webp');
select claim_media_upload((select big from up), 20000, 'image/webp');
select pg_temp.as_('b');
select throws_like(
  $$select set_my_avatar_v3('01000000652', 'https://media.rontab.com/' || (select small from up))$$,
  '%ماوصلتش%', 'someone else''s file is refused');
select pg_temp.as_('a');
select set_my_avatar_v3('01000000651', 'https://media.rontab.com/' || (select small from up),
                        'https://media.rontab.com/' || (select big from up));
select is((select avatar from members where phone = '01000000651'),
          'https://media.rontab.com/' || (select small from up), 'the thumbnail is an address now');
select is((select avatar_hd from members where phone = '01000000651'),
          'https://media.rontab.com/' || (select big from up), 'and the big copy');
select is(my_photo_data('01000000651'), null, 'nothing left to move');
select is(my_photo_is_old('01000000651'), false, 'not an old photo');
select set_my_avatar_v3('01000000651', '');
select is((select avatar || avatar_hd from members where phone = '01000000651'), '', 'empty removes it');

select * from finish();
rollback;

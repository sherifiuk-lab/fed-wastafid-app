-- «حدّث صورتك»: old photos (no big copy) get a card and one notice, once ever.
-- Run with: supabase test db
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(7);

create function pg_temp.hdr(p_token text) returns void language sql as $$
  select set_config('request.headers',
                    json_build_object('x-fw-token', coalesce(p_token, ''), 'cf-connecting-ip', '9.9.9.9')::text, true);
$$;
create temp table tok (who text primary key, token text);
create function pg_temp.keep(p_who text, p_payload jsonb) returns void language sql as $$
  insert into tok values (p_who, p_payload ->> 'token') on conflict (who) do update set token = excluded.token;
$$;
create function pg_temp.t(p_who text) returns text language sql as $$ select token from tok where who = p_who $$;

select pg_temp.hdr(null);
select pg_temp.keep('a', register_account('أحمد', '01000000001', null, '1111', null));
select pg_temp.keep('b', register_account('بسمة', '01000000002', null, '2222', null));
select pg_temp.keep('c', register_account('كريم', '01000000003', null, '3333', null));
-- أحمد: old photo; بسمة: new photo with a big copy; كريم: no photo.
update members set avatar = 'data:image/jpeg;base64,old' where phone = '01000000001';
update members set avatar = 'data:image/jpeg;base64,s', avatar_hd = 'data:image/jpeg;base64,b'
 where phone = '01000000002';
delete from one_time_notices where key = 'photo_refresh';

select pg_temp.hdr(pg_temp.t('a'));
select is(my_photo_is_old('01000000001'), true, 'a photo without a big copy is old');
select pg_temp.hdr(pg_temp.t('b'));
select is(my_photo_is_old('01000000002'), false, 'a photo with a big copy is not');
select pg_temp.hdr(pg_temp.t('c'));
select is(my_photo_is_old('01000000003'), false, 'no photo is not old (the photo gate handles it)');

select is(send_photo_refresh_notice(true), 1, 'one notice, only to the old photo');
select is((select count(*)::int from user_notifications
            where phone = '01000000001' and title = 'حدّث صورتك ✨'), 1, 'and it is his');
select is(send_photo_refresh_notice(true), 0, 'never sent twice');

-- Uploading again makes the card go away.
select pg_temp.hdr(pg_temp.t('a'));
select set_my_avatar_v2('01000000001', 'data:image/jpeg;base64,s', 'data:image/jpeg;base64,b');
select is(my_photo_is_old('01000000001'), false, 'a new upload is not old');

select * from finish();
rollback;

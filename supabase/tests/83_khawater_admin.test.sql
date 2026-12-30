-- Daily limits set by the admin, and the admin's ⋯ on a post (20270307000000_khawater_admin.sql).
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(24);

insert into auth.users (id, email) values ('00000000-0000-4000-8000-0000000000ad', 'admin@test.local');
insert into admins (user_id) values ('00000000-0000-4000-8000-0000000000ad');
insert into members (phone, name, points) values ('01000000922', 'كريم', 0);
create function pg_temp.put(k text, v integer) returns void language sql as
  $$ update settings set value = to_jsonb(v) where key = k; $$;
create function pg_temp.today(k text) returns integer language sql as
  $$ select coalesce(max(n), 0) from khawater_days where phone = '01000000921' and kind = k; $$;
select set_config('request.headers', json_build_object('x-fw-token',
  register_account('منى سعيد', '01000000921', null, '1111', null) ->> 'token', 'cf-connecting-ip', '9.9.9.9')::text, true);

select is(_khawater_max('text') || '/' || _khawater_max('photo') || '/' || _khawater_max('video'), '0/30/15', 'as it ships');
select ok(_upload_cap() > 30 + 15 * 2, 'uploads leave room for the limits');

select lives_ok($$select _khawater_count('01000000921', 'text', true) from generate_series(1, 40)$$, '0 = no limit');
select pg_temp.put('khawater_max_videos', 2);
select lives_ok($$select _khawater_count('01000000921', 'video', true) from generate_series(1, 2)$$, 'two videos');
select throws_like($$select _khawater_count('01000000921', 'video', true)$$, '%الفيديوهات النهارده (2)%', 'not a third');
select is(pg_temp.today('video'), 2, 'a refused one is not counted');
select throws_like($$select _khawater_count('01000000921', 'video', false)$$, '%الفيديوهات%', 'asked before the upload, too');
select is(pg_temp.today('video'), 2, 'asking counts nothing');
select lives_ok($$select _khawater_count('01000000921', 'photo', true)$$, 'photos have their own limit');
select lives_ok($$select _khawater_count('01000000922', 'video', true)$$, 'and so has each member');
select pg_temp.put('khawater_max_videos', 3);
select lives_ok($$select _khawater_count('01000000921', 'video', true)$$, 'raised by the admin: at once');
update khawater_days set day = day - 1;
select lives_ok($$select _khawater_count('01000000921', 'video', true)$$, 'a new day');

-- Through the real posting function.
select pg_temp.put('khawater_max_texts', 1);
select lives_ok($$select post_create_v2('01000000921', 'أول واحدة')$$, 'the first of today');
select throws_like($$select post_create_v2('01000000921', 'تاني واحدة')$$, '%المكتوبة النهارده (1)%', 'the second is refused');
delete from posts where author = '01000000921';
select throws_like($$select post_create('01000000921', 'بعد المسح')$$, '%المكتوبة%', 'deleting does not give it back');

-- The admin's menu.
insert into posts (id, author, body, image_url, created_at) values
  ('00000000-0000-4000-8000-000000000092', '01000000922', 'صورة قديمة', 'https://media.rontab.com/members/x.jpg', now() - interval '40 days');
select throws_like($$select admin_delete_post('00000000-0000-4000-8000-000000000092')$$, '%صلاحية%', 'not for members');
select throws_like($$select admin_keep_post('00000000-0000-4000-8000-000000000092', true)$$, '%صلاحية%', 'nor this');
select throws_like($$select admin_post_info('00000000-0000-4000-8000-000000000092')$$, '%صلاحية%', 'nor the author''s number');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000ad","role":"authenticated"}', true);
select lives_ok($$select _khawater_count('01000000921', 'text', true) from generate_series(1, 5)$$, 'an admin has no limit');
select ok((select _post_due_at(p) < now() from posts p where author = '01000000922'), 'an old photo is due');
select admin_keep_post('00000000-0000-4000-8000-000000000092', true);
select is((select _post_due_at(p) from posts p where author = '01000000922'), null, 'kept: never');
select is(admin_post_info('00000000-0000-4000-8000-000000000092') ->> 'phone', '01000000922', 'who wrote it');
select admin_delete_post('00000000-0000-4000-8000-000000000092');
select is((select count(*) from posts where author = '01000000922'), 0::bigint, 'deleted');
select is((select title from user_notifications where phone = '01000000922' and title like '%اتمسحت%'), 'خاطرتك اتمسحت', 'and its author is told');
select * from finish();
rollback;

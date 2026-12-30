-- Old videos and photos: nothing while off; told three days ahead, then gone (20270306000000_media_cleanup.sql).
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(26);

create function pg_temp.url(n integer, ext text) returns text language sql as $$
  select 'https://media.rontab.com/members/00000000-0000-4000-8000-00000000000' || n || '.' || ext; $$;
insert into members (phone, name, points) values ('01000000911', 'منى', 50), ('01000000912', 'كريم', 0);
insert into posts (author, body, reel_url, reel_type, created_at) values
  ('01000000911', 'old video', pg_temp.url(1, 'mp4'), 'video', now() - interval '20 days'),
  ('01000000911', 'due in 2', pg_temp.url(2, 'mp4'), 'video', now() - interval '12 days'),
  ('01000000912', 'new video', pg_temp.url(3, 'mp4'), 'video', now() - interval '5 days'),
  ('01000000912', 'pinned later', pg_temp.url(4, 'mp4'), 'video', now() - interval '20 days');
insert into posts (author, body, image_url, created_at) values
  ('01000000912', 'young photo', pg_temp.url(5, 'jpg'), now() - interval '20 days');
insert into posts (author, body, created_at) values ('01000000911', 'words', now() - interval '200 days');
insert into post_comments (post_id, author, body) select id, '01000000912', 'حلو' from posts where body = 'old video';
insert into stories (author, media_url, media_type, width, height, expires_at)
  values ('01000000911', pg_temp.url(6, 'jpg'), 'image', 9, 16, now() + interval '1 day');
delete from user_notifications where phone like '0100000091_';

insert into media_scans (id, finished_at) values ('00000000-0000-4000-8000-0000000000aa', now());
insert into media_files (path, bytes, uploaded_at, scan_id)
  select 'members/00000000-0000-4000-8000-00000000000' || n || case when n in (5, 6) then '.jpg' else '.mp4' end, 100, now() - interval '20 days',
         '00000000-0000-4000-8000-0000000000aa' from generate_series(1, 9) n;
insert into media_files values ('live/bundle.zip', 9, now() - interval '20 days', '00000000-0000-4000-8000-0000000000aa'),
  ('members/00000000-0000-4000-8000-0000000000bb.mp4', 9, now() - interval '1 day', '00000000-0000-4000-8000-0000000000aa');

-- Off: as it ships.
select is(_media_cleanup_on(), false, 'it ships off');
select is(_media_tell(), 0, 'off: nobody is told');
update posts set goes_told_at = now() - interval '9 days';
select is(_media_posts_go(), 0, 'off: no post goes, even one marked');
select is(_media_sweep_start(), null, 'off: no files go');
insert into media_sweeps (id) values ('00000000-0000-4000-8000-0000000000cc');
select throws_ok($$select media_sweep_step('00000000-0000-4000-8000-0000000000cc')$$, 'not allowed', 'off: the site gets no list');
select is((select _post_card('01000000911', p) ->> 'goes_at' from posts p where body = 'old video'), null, 'off: no countdown');
insert into user_notifications (phone, kind, title, body, created_at) values
  ('01000000911', 'system', 'قديم', '', now() - interval '40 days'), ('01000000911', 'system', 'أقدم', '', now() - interval '91 days');
select _prune_notifications();
select results_eq($$select title from user_notifications where phone = '01000000911'$$, $$values ('قديم'::text)$$, 'off: notices stay 90 days');
update posts set goes_told_at = null;

update settings set value = '1' where key = 'media_cleanup_on';
select is(_media_posts_go(), 0, 'on: an old post never goes before its author is told');
select is(_media_tell(), 3, 'three posts are near their end');
select is(_media_tell(), 0, 'told once');
select is((select count(*) from user_notifications where title like '⏳%'), 2::bigint, 'one notice an author');
select is((select data ->> 'route' from user_notifications where title like '⏳%' and phone = '01000000911'), '/khawater?show=mine', 'two posts: my posts');
select is(_media_posts_go(), 0, 'told, and still three days to go');
select ok((select (_post_card('01000000911', p) ->> 'goes_at')::timestamptz = now() + interval '3 days' from posts p where body = 'old video'), 'its author sees when');
select is((select _post_card('01000000912', p) ->> 'goes_at' from posts p where body = 'old video'), null, 'others do not');

update posts set goes_told_at = now() - interval '73 hours' where goes_told_at is not null;
update posts set pinned_at = now() where body = 'pinned later';
insert into user_notifications (phone, kind, title, body, data) select '01000000911', 'system', 'عن الخاطرة', '', jsonb_build_object('post', id) from posts where body = 'old video';
select is(_media_posts_go(), 1, 'only the one whose time is up');
select results_eq($$select body from posts where author like '0100000091_' order by body$$,
  $$values ('due in 2'::text), ('new video'), ('pinned later'), ('words'), ('young photo')$$, 'words, pinned and young ones stay');
select is((select count(*) from user_notifications where title = 'عن الخاطرة'), 0::bigint, 'its notices go with it');
select is((select points from members where phone = '01000000911'), 50, 'the points stay');

select results_eq($$select path from _media_left_behind() order by 1$$,
  $$select 'members/00000000-0000-4000-8000-00000000000' || n || '.mp4' from unnest(array[1, 7, 8, 9]) n$$,
  'the old video''s file and three nothing shows; not the story, a fresh upload or other files');
select isnt(_media_sweep_start(), null, 'the sweep starts');
set local role anon;
select is(array_length(media_sweep_step('00000000-0000-4000-8000-0000000000cc'), 1), 4, 'the site gets the list');
select is(array_length(media_sweep_step('00000000-0000-4000-8000-0000000000cc',
  array['members/00000000-0000-4000-8000-000000000001.mp4', 'members/00000000-0000-4000-8000-000000000003.mp4']), 1), 3, 'and reports what is gone');
select throws_ok($$select _media_posts_go()$$, '42501', null, 'nobody else can start it');
reset role;
select is((select files from media_sweeps where id = '00000000-0000-4000-8000-0000000000cc'), 1, 'a file still shown is not counted');

delete from posts where author like '0100000091_';
select is(_media_sweep_start(), null, 'more than half of all files at once: it stops itself');
select * from finish();
rollback;

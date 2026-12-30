-- What would go, counted without deleting anything (20270305000000_media_trial.sql).
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(11);

insert into members (phone, name) values ('01000000901', 'منى'), ('01000000902', 'متجر');
insert into ads (title, url, owner_phone) values ('عرض', 'https://media.rontab.com/members/00000000-0000-4000-8000-000000000009.jpg', '01000000902');
insert into posts (author, body, reel_url, reel_type, created_at) values
  ('01000000901', '', 'https://media.rontab.com/members/00000000-0000-4000-8000-000000000001.mp4', 'video', now() - interval '15 days'),
  ('01000000901', '', 'https://media.rontab.com/members/00000000-0000-4000-8000-000000000002.mp4', 'video', now() - interval '10 days'),
  ('01000000902', '', 'https://media.rontab.com/members/00000000-0000-4000-8000-000000000003.mp4', 'video', now() - interval '15 days');
insert into posts (author, body, image_url, created_at) values
  ('01000000901', '', 'https://media.rontab.com/members/00000000-0000-4000-8000-000000000004.jpg', now() - interval '31 days'),
  ('01000000901', '', 'https://media.rontab.com/members/00000000-0000-4000-8000-000000000005.jpg', now() - interval '20 days');
insert into posts (author, body, created_at) values ('01000000901', 'كلام بس', now() - interval '90 days');

update posts set pinned_at = now(), created_at = now() - interval '40 days' where image_url like '%05.jpg';

create temp table s as select gen_random_uuid() as id;
grant select on s to anon;
insert into media_scans (id) select id from s;

set local role anon;
select throws_ok($$select media_scan_page(gen_random_uuid(), '[]', false)$$, 'not allowed', 'a wrong ticket is refused');
select throws_ok($$select * from _media_trial()$$, '42501', null, 'the plan is not public');
select throws_ok($$select * from media_files$$, '42501', null, 'nor the list of files');
select lives_ok($$select media_scan_page((select id from s), (
  select jsonb_agg(jsonb_build_object('path', 'members/00000000-0000-4000-8000-00000000000' || n || case when n < 4 then '.mp4' else '.jpg' end,
                                      'bytes', 1048576 * n, 'at', now() - interval '9 days'))
    from generate_series(1, 9) n), true)$$, 'the site brings the list');
select throws_ok($$select media_scan_page((select id from s), '[]', false)$$, 'not allowed', 'the ticket works once');
reset role;

select results_eq($$select items, mb from _media_trial() where what = 'delete: video'$$, $$values (2::bigint, 4.0)$$, 'two old videos, an advertiser''s too');
select results_eq($$select items, mb from _media_trial(7) where what = 'delete: video'$$, $$values (3::bigint, 6.0)$$, 'three in a week');
select results_eq($$select items, mb from _media_trial() where what = 'keep (pinned): photo'$$, $$values (1::bigint, 5.0)$$, 'the pinned one stays');
select results_eq($$select items, mb from _media_trial() where what = 'delete: photo'$$, $$values (1::bigint, 4.0)$$, 'one old photo');
select results_eq($$select files, mb from _media_trial() where what like 'left behind%'$$, $$values (3::bigint, 21.0)$$, 'files nothing shows: 6, 7 and 8; the ad keeps 9');
select is((select count(*) from posts where author like '0100000090_'), 6::bigint, 'nothing was deleted');

select * from finish();
rollback;

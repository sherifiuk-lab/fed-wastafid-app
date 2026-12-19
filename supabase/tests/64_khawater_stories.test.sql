-- «حالات» (20270213000000_khawater_stories.sql). Run with: supabase test db
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(25);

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

create temp table tok (who text primary key, token text);
select pg_temp.hdr(null);
insert into tok select 'a', register_account('حالة أولى', '01000000641', null, '1111', null) ->> 'token';
insert into tok select 'b', register_account('حالة تانية', '01000000642', null, '2222', null) ->> 'token';
insert into tok select 'c', register_account('حالة تالتة', '01000000643', null, '3333', null) ->> 'token';
insert into tok select 'd', register_account('حالة رابعة', '01000000644', null, '4444', null) ->> 'token';
create function pg_temp.as_(p_who text) returns void language sql as $$
  select pg_temp.hdr((select token from tok where who = p_who)) $$;

-- Upload: a one-time path for this member, then the file is claimed.
select pg_temp.as_('a');
create temp table up as select request_story_media('01000000641', 'mp4') as path;
select matches((select path from up), '^members/[0-9a-f-]{36}\.mp4$', 'a video gets an .mp4 path');
select throws_like($$select request_story_media('01000000641', 'exe')$$, '%غير مدعوم%', 'other files are refused');
select throws_like($$select request_story_media('01000000642', 'jpg')$$, '%الجلسة%', 'only for the signed-in member');
select throws_like($$select story_create('01000000641', 'https://media.rontab.com/' || (select path from up), 'video', 720, 1280)$$,
  '%ماوصلش%', 'a file that never arrived is refused');
select claim_media_upload((select path from up), 1000, 'video/mp4');
create temp table made as
  select story_create('01000000641', 'https://media.rontab.com/' || (select path from up), 'video', 720, 1280,
                      null, ' صباح الخير ') as j;
select is((select j ->> 'type' from made), 'video', 'a video story is published');
select is((select j ->> 'caption' from made), 'صباح الخير', 'with its words, trimmed');
select ok((select (j ->> 'expires_at')::timestamptz between now() + interval '23 hours 59 minutes'
                                                        and now() + interval '24 hours 1 minute' from made),
  'for 24 hours');
select throws_like($$select story_create('01000000642', 'https://media.rontab.com/' || (select path from up), 'video')$$,
  '%الجلسة%', 'nobody else can use my file');

-- The row: mine first for me; for others, the card and «شافها».
create function pg_temp.sid() returns uuid language sql as $$ select (j ->> 'id')::uuid from made $$;
select is((stories_feed('01000000641') -> 0 ->> 'mine')::boolean, true, 'my card comes first for me');
select pg_temp.as_('b');
select is(jsonb_array_length(stories_feed('01000000642')), 1, 'others see one card');
select is((stories_feed('01000000642') -> 0 ->> 'all_seen')::boolean, false, 'not seen yet');
select ok((stories_feed('01000000642') -> 0 -> 'items' -> 0 ->> 'views') is null, 'others do not get the view count');
select story_seen('01000000642', pg_temp.sid());
select story_seen('01000000642', pg_temp.sid());
select is((stories_feed('01000000642') -> 0 ->> 'all_seen')::boolean, true, 'seen after «شافها»');
select throws_like($$select story_viewers('01000000642', pg_temp.sid())$$, '%مش بتاعتك%', 'only the author sees who saw it');
select throws_like($$select story_delete('01000000642', pg_temp.sid())$$, '%مش بتاعتك%', 'only the author deletes it');
select pg_temp.as_('a');
select is((story_viewers('01000000641', pg_temp.sid()) ->> 'count')::int, 1, 'the author sees one viewer, once');
select is((stories_feed('01000000641') -> 0 -> 'items' -> 0 ->> 'views')::int, 1, 'and the count on the card');

-- Blocked: gone both ways.
insert into member_blocks (blocker, blocked) values ('01000000641', '01000000644');
select pg_temp.as_('d');
select is(jsonb_array_length(stories_feed('01000000644')), 0, 'a blocked member does not see it');

-- Reports: three members hide it; the admin brings it back.
select pg_temp.as_('a');
select throws_like($$select story_report('01000000641', pg_temp.sid(), 'spam')$$, '%حالتك%', 'not my own');
select pg_temp.as_('b');
select story_report('01000000642', pg_temp.sid(), 'spam');
select pg_temp.as_('c');
select story_report('01000000643', pg_temp.sid(), 'spam');
select is(jsonb_array_length(stories_feed('01000000643')), 1, 'two reports: still there');
insert into members (name, phone, pin_hash) values ('مبلّغ', '01000000645', 'x');
insert into story_reports (story_id, reporter) values (pg_temp.sid(), '01000000645');
select story_report('01000000643', pg_temp.sid(), 'spam');
select pg_temp.as_('b');
select story_report('01000000642', pg_temp.sid(), 'abuse');
select is(jsonb_array_length(stories_feed('01000000642')), 0, 'three reports: hidden');
select pg_temp.admin(true);
select is(jsonb_array_length(admin_stories('reported')), 1, 'the admin sees it under reported');
select admin_hide_story(pg_temp.sid(), false);
select pg_temp.admin(false);
select is(jsonb_array_length(stories_feed('01000000642')), 1, 'brought back by the admin');

-- After 24 hours it leaves the row; two days later the nightly job drops it.
update stories set created_at = now() - interval '3 days', expires_at = now() - interval '2 days 1 minute';
select is(jsonb_array_length(stories_feed('01000000642')), 0, 'gone after 24 hours');
select is(_stories_cleanup(), 1, 'the nightly job drops ended stories');

select * from finish();
rollback;

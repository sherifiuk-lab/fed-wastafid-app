-- «حالات»: length set by the admin, 3 pins, and the reel post (20270215000000_stories_reels.sql).
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(22);

create function pg_temp.hdr(p_token text) returns void language sql as $$
  select set_config('request.headers',
                    json_build_object('x-fw-token', coalesce(p_token, ''), 'cf-connecting-ip', '9.9.9.9')::text, true);
$$;
create function pg_temp.admin(p_on boolean) returns void language sql as $$
  select set_config('request.jwt.claim.sub', case when p_on then '00000000-0000-0000-0000-0000000000ae' else '' end, true),
         set_config('request.jwt.claims',
                    case when p_on then '{"sub":"00000000-0000-0000-0000-0000000000ae","role":"authenticated"}' else '' end, true);
$$;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000ae', 'admin66@test.local');
insert into admins (user_id) values ('00000000-0000-0000-0000-0000000000ae');

create temp table tok (who text primary key, token text);
select pg_temp.hdr(null);
insert into tok select 'a', register_account('ريلز أول', '01000000661', null, '1111', null) ->> 'token';
insert into tok select 'b', register_account('ريلز تاني', '01000000662', null, '2222', null) ->> 'token';
create function pg_temp.as_(p_who text) returns void language sql as $$
  select pg_temp.hdr((select token from tok where who = p_who)) $$;

-- Four stories by a; the first also goes into «خواطر», the last one doesn't.
select pg_temp.as_('a');
create temp table up (n int, path text);
insert into up select g, request_story_media('01000000661', 'jpg') from generate_series(1, 4) g;
select claim_media_upload(path, 1000, 'image/jpeg') from up;
create temp table made (n int, j jsonb);
insert into made select n, story_create('01000000661', 'https://media.rontab.com/' || path, 'image', 1080, 1920,
                                        null, 'حالة ' || n, n < 4) from up order by n;
create function pg_temp.sid(p_n int) returns uuid language sql as $$
  select (j ->> 'id')::uuid from made where n = p_n $$;

select ok((select j ->> 'post_id' from made where n = 1) is not null, 'the story is also a post');
select is((select j ->> 'post_id' from made where n = 4), null, 'unless the member says no');
select is((select reel_url from posts where id = (select (j ->> 'post_id')::uuid from made where n = 1)),
          'https://media.rontab.com/' || (select path from up where n = 1), 'the post carries the reel');
select pg_temp.as_('b');
create temp table feed as select x from jsonb_array_elements(posts_feed('01000000662', 'all') -> 'items') x;
select is((select x -> 'reel' ->> 'type' from feed where x ->> 'body' = 'حالة 1'), 'image',
          'the feed card has the reel, the caption as its words');
select is((select (x ->> 'image_w')::int from feed where x ->> 'body' = 'حالة 1'), 1080, 'and its size');
select is((select count(*)::int from feed where x -> 'reel' is not null and x -> 'reel' <> 'null'::jsonb), 3,
          'three reels in «خواطر»');
select ok(abs(extract(epoch from ((select expires_at from stories where id = pg_temp.sid(1))
                                  - (select created_at from stories where id = pg_temp.sid(1)))) - 86400) < 2,
          '24 hours until the admin changes it');

-- The admin: the length.
select throws_like($$select admin_set_story_hours(72)$$, '%صلاحية%', 'admins only');
select pg_temp.admin(true);
select throws_like($$select admin_set_story_hours(721)$$, '%٣٠ يوم%', 'up to 30 days');
select is((admin_set_story_hours(72) ->> 'hours')::int, 72, 'three days now');
select ok(abs(extract(epoch from ((select expires_at from stories where id = pg_temp.sid(1))
                                  - (select created_at from stories where id = pg_temp.sid(1)))) - 3 * 86400) < 2,
          'live stories follow the new length');

-- Pins: 3 at most, first in the row, past their end.
select admin_pin_story(pg_temp.sid(1), true);
select admin_pin_story(pg_temp.sid(2), true);
select is((admin_pin_story(pg_temp.sid(3), true) ->> 'pinned')::int, 3, 'three pinned');
select throws_like($$select admin_pin_story(pg_temp.sid(4), true)$$, '%٣ حالات%', 'not a fourth');
select is(jsonb_array_length(admin_stories('pinned')), 3, 'the pinned filter');
select pg_temp.admin(false);
select pg_temp.as_('b');
select is(stories_feed('01000000662') -> 0 ->> 'key', 'pin-' || pg_temp.sid(3), 'the newest pin comes first');
select is(stories_feed('01000000662') -> 0 ->> 'pinned', 'true', 'marked pinned');
select is(stories_feed('01000000662') -> 3 -> 'items' -> 0 ->> 'id', pg_temp.sid(4)::text,
          'the rest of a''s stories after the pins');
update stories set expires_at = now() - interval '5 days';
select is(jsonb_array_length(stories_feed('01000000662')), 3, 'pinned ones stay past their end');
select is(_stories_cleanup(), 1, 'the nightly job keeps pinned ones');

-- Hiding a pinned story unpins it; the post stays.
select pg_temp.admin(true);
select admin_hide_story(pg_temp.sid(1), true);
select is((admin_story_settings() ->> 'pinned')::int, 2, 'hidden is unpinned');
select pg_temp.admin(false);
select is(jsonb_array_length(stories_feed('01000000662')), 2, 'two left in the row');
select ok(exists (select 1 from posts where id = (select (j ->> 'post_id')::uuid from made where n = 1)),
          'the reel post outlives its story');

select * from finish();
rollback;

-- «خواطر» with a video link (20270314000000_post_links.sql). Run with: supabase test db
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(20);

create function pg_temp.hdr(p_token text) returns void language sql as $$
  select set_config('request.headers',
                    json_build_object('x-fw-token', coalesce(p_token, ''), 'cf-connecting-ip', '9.9.9.9')::text, true);
$$;

select ok(_post_link_ok('https://www.tiktok.com/@koshary/video/7300000000000000001'), 'TikTok');
select ok(_post_link_ok('https://youtu.be/dQw4w9WgXcQ'), 'YouTube');
select ok(_post_link_ok('https://www.facebook.com/reel/987654321'), 'Facebook');
select ok(_post_link_ok('https://www.instagram.com/reel/Cabc_1/'), 'Instagram');
select ok(not _post_link_ok('http://www.tiktok.com/@a/video/7300000000000000001'), 'https only');
select ok(not _post_link_ok('https://tiktok.com.evil.example/video/1'), 'not another site that looks like it');
select ok(not _post_link_ok('https://www.tiktok.com@evil.example/video/1'), 'not a name before the site');
select ok(not _post_link_ok('https://evil.example/?u=https://www.tiktok.com/a'), 'not inside another address');
select ok(not _post_link_ok('https://www.facebook.com/a"onload="x'), 'no quotes');
select ok(not _post_link_ok(null), 'nothing is not a link');

select pg_temp.hdr(null);
create temp table tok as
  select register_account('لينك أول', '01000000591', null, '1111', null) ->> 'token' as token;
create temp table tok2 as
  select register_account('لينك تاني', '01000000592', null, '2222', null) ->> 'token' as token;
select pg_temp.hdr((select token from tok));

select throws_like($$select post_create_link('01000000592', 'https://youtu.be/dQw4w9WgXcQ')$$, '%الجلسة%',
  'only for the signed-in member');
select throws_like($$select post_create_link('01000000591', 'https://evil.example/v')$$, '%اللينك%', 'other sites are refused');
create temp table made as
  select post_create_link('01000000591', 'https://youtu.be/dQw4w9WgXcQ', '', 'public', 'happy') as j;
select is((select j ->> 'link' from made), 'https://youtu.be/dQw4w9WgXcQ', 'published without words');
select is((select j ->> 'mood' from made), 'happy', 'with its mood');

select pg_temp.hdr((select token from tok2));
select is(posts_feed('01000000592') -> 'items' -> 0 ->> 'link', 'https://youtu.be/dQw4w9WgXcQ', 'others see it in the feed');
select throws_ok($$select post_update('01000000592', (select (j ->> 'id')::uuid from made), 'x', 'public')$$,
  'الخاطرة دي مش متاحة', 'only its writer edits it');

select pg_temp.hdr((select token from tok));
select is(post_update('01000000591', (select (j ->> 'id')::uuid from made), '', 'followers', 'g2') ->> 'bg', null,
  'edited: still no words needed, and no colour card');
select is((select link_url from posts where id = (select (j ->> 'id')::uuid from made)), 'https://youtu.be/dQw4w9WgXcQ',
  'the link stays');
create temp table words as select post_create('01000000591', 'كلام') as j;
select is((select j ->> 'link' from words), '', 'a post of words has no link');
select throws_ok($$select post_update('01000000591', (select (j ->> 'id')::uuid from words), ' ', 'public')$$,
  'اكتب حاجة الأول', 'and still needs its words');

select * from finish();
rollback;

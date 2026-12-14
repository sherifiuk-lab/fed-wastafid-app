-- «خواطر» with a photo (20270201000000_khawater_photos.sql). Run with: supabase test db
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(16);

create function pg_temp.hdr(p_token text) returns void language sql as $$
  select set_config('request.headers',
                    json_build_object('x-fw-token', coalesce(p_token, ''), 'cf-connecting-ip', '9.9.9.9')::text, true);
$$;

select pg_temp.hdr(null);
create temp table tok as
  select register_account('صورة أولى', '01000000581', null, '1111', null) ->> 'token' as token;
create temp table tok2 as
  select register_account('صورة تانية', '01000000582', null, '2222', null) ->> 'token' as token;

select has_column('posts', 'image_url', 'posts have a photo column');
select is((select count(*) from posts where image_url is null), 0::bigint, 'no post has a null photo');

-- Any member (not only advertisers) gets a .jpg ticket.
select pg_temp.hdr((select token from tok));
create temp table pic as select request_post_photo('01000000581') as path;
select matches((select path from pic), '^members/[0-9a-f-]{36}\.jpg$', 'the ticket is a .jpg path');
select throws_like($$select request_post_photo('01000000582')$$, '%الجلسة%',
  'only for the signed-in member');

-- Not uploaded yet: refused.
select throws_like($$select post_create_v2('01000000581', '', 'public', null, null, null,
  'https://media.rontab.com/' || (select path from pic), 1080, 1350)$$, '%الصورة%',
  'a photo that was never uploaded is refused');

select claim_media_upload((select path from pic), 1000, 'image/jpeg');
create temp table made as select post_create_v2('01000000581', '', 'public', 'g2', 'happy', null,
  'https://media.rontab.com/' || (select path from pic), 1080, 1350) as j;
select is((select j ->> 'image' from made), 'https://media.rontab.com/' || (select path from pic),
  'a photo post with no words is published');
select is((select (j ->> 'image_w')::int * 10000 + (j ->> 'image_h')::int from made), 1080 * 10000 + 1350,
  'with its size');
select is((select j ->> 'bg' from made), null, 'a photo post has no colour card');
select is((select hidden_at from posts where id = (select (j ->> 'id')::uuid from made)), null,
  'published at once');

-- Another member can't use the same photo.
select pg_temp.hdr((select token from tok2));
select throws_like($$select post_create_v2('01000000582', 'سرقة', 'public', null, null, null,
  'https://media.rontab.com/' || (select path from pic), 1080, 1080)$$, '%الصورة%',
  'someone else''s photo is refused');
select ok((select (posts_feed('01000000582') -> 'items') @> jsonb_build_array(jsonb_build_object(
    'id', (select j ->> 'id' from made),
    'image', 'https://media.rontab.com/' || (select path from pic)))),
  'the feed sends the photo');
select is((select post_detail('01000000582', (select (j ->> 'id')::uuid from made)) ->> 'image'),
  'https://media.rontab.com/' || (select path from pic), 'the post page sends the photo');

-- Editing keeps the photo; the words may stay empty.
select pg_temp.hdr((select token from tok));
select is((select post_update('01000000581', (select (j ->> 'id')::uuid from made), 'كلام جديد', 'followers')
             ->> 'image'), 'https://media.rontab.com/' || (select path from pic), 'editing keeps the photo');
select lives_ok($$select post_update('01000000581', (select (j ->> 'id')::uuid from made), '', 'public')$$,
  'and the words can be removed again');

-- Without a photo, words are still required (old and new calls).
select throws_like($$select post_create_v2('01000000581', '  ', 'public')$$, '%اكتب حاجة%',
  'no words and no photo is refused');
select is((select post_create('01000000581', 'من غير صورة', 'public') ->> 'image'), '',
  'older apps still post words only');

select * from finish();
rollback;

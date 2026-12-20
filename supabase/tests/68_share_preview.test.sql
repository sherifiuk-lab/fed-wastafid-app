-- Shared posts show the post itself (20270217000000_share_preview.sql).
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(16);

create function pg_temp.hdr(p_token text) returns void language sql as $$
  select set_config('request.headers',
                    json_build_object('x-fw-token', coalesce(p_token, ''), 'cf-connecting-ip', '9.9.9.8')::text, true);
$$;
create temp table tok (who text primary key, token text);
select pg_temp.hdr(null);
insert into tok select 'a', register_account('منى أحمد سالم', '01000000681', null, '1111', null) ->> 'token';
insert into tok select 'b', register_account('كريم', '01000000682', null, '2222', null) ->> 'token';

insert into posts (id, author, body, bg, visibility, image_url, image_w, image_h) values
  ('00000000-0000-0000-0000-000000000681', '01000000681', 'يارب يارب', 'g1', 'public', '', 0, 0),
  ('00000000-0000-0000-0000-000000000682', '01000000681', 'صورة', null, 'public', 'https://m.example/p.jpg', 1080, 1350),
  ('00000000-0000-0000-0000-000000000683', '01000000681', 'لأصحابي بس', null, 'followers', '', 0, 0),
  ('00000000-0000-0000-0000-000000000684', '01000000681', 'ليا', null, 'private', '', 0, 0);
insert into posts (id, author, body, visibility, reel_url, reel_type, reel_poster) values
  ('00000000-0000-0000-0000-000000000685', '01000000681', 'ريل', 'public', 'https://m.example/r.mp4', 'video', 'https://m.example/r.jpg');
insert into ad_upload_tickets (path, phone) values ('members/share-681.jpg', '01000000681'),
                                                  ('members/share-682.jpg', '01000000682');

-- The preview: public posts only, for anyone.
select pg_temp.hdr(null);
select is(post_share_card('00000000-0000-0000-0000-000000000681') ->> 'name', 'منى أحمد', 'the short name');
select is(post_share_card('00000000-0000-0000-0000-000000000681') ->> 'image', '', 'words without a picture yet');
select is(post_share_card('00000000-0000-0000-0000-000000000682') ->> 'image', 'https://m.example/p.jpg', 'a photo post: its photo');
select is((post_share_card('00000000-0000-0000-0000-000000000682') ->> 'image_h')::int, 1350, 'with its size');
select is(post_share_card('00000000-0000-0000-0000-000000000685') ->> 'image', 'https://m.example/r.jpg', 'a reel: its cover');
select is(post_share_card('00000000-0000-0000-0000-000000000685') ->> 'video', 'https://m.example/r.mp4', 'and its video');
select is(post_share_card('00000000-0000-0000-0000-000000000683'), null, 'followers only: nothing');
select is(post_share_card('00000000-0000-0000-0000-000000000684'), null, 'private: nothing');
update posts set hidden_at = now() where id = '00000000-0000-0000-0000-000000000682';
select is(post_share_card('00000000-0000-0000-0000-000000000682'), null, 'hidden by the admin: nothing');

-- The author saves a picture of the words.
select pg_temp.hdr((select token from tok where who = 'b'));
select throws_ok($$select post_set_share_image('01000000682', '00000000-0000-0000-0000-000000000681',
  'https://x.supabase.co/storage/v1/object/public/ads/members/share-682.jpg')$$,
  'P0001', 'الخاطرة دي مش متاحة', 'not someone else''s post');
select pg_temp.hdr((select token from tok where who = 'a'));
select throws_ok($$select post_set_share_image('01000000681', '00000000-0000-0000-0000-000000000681',
  'https://x.supabase.co/storage/v1/object/public/ads/members/share-682.jpg')$$,
  'P0001', 'الصورة مش سليمة، اختارها تاني', 'only a picture I uploaded');
select lives_ok($$select post_set_share_image('01000000681', '00000000-0000-0000-0000-000000000681',
  'https://x.supabase.co/storage/v1/object/public/ads/members/share-681.jpg')$$, 'the author saves it');
select is(post_share_card('00000000-0000-0000-0000-000000000681') ->> 'image',
  'https://x.supabase.co/storage/v1/object/public/ads/members/share-681.jpg', 'the preview shows it');
select is((post_share_card('00000000-0000-0000-0000-000000000681') ->> 'image_w')::int, 1200, '1200 × 630');

-- New words: the old picture goes.
update posts set body = 'يارب' where id = '00000000-0000-0000-0000-000000000681';
select is(post_share_card('00000000-0000-0000-0000-000000000681') ->> 'image', '', 'edited: drawn again');

select pg_temp.hdr(null);
select throws_ok($$select post_set_share_image(null, '00000000-0000-0000-0000-000000000681', 'x.jpg')$$,
  '28000', null, 'no session');

select * from finish();
rollback;

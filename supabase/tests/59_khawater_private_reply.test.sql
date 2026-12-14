-- «رد خاص» on «خواطر» comments (20270202000000_khawater_private_reply.sql). Run with: supabase test db
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(12);

create function pg_temp.hdr(p_token text) returns void language sql as $$
  select set_config('request.headers',
                    json_build_object('x-fw-token', coalesce(p_token, ''), 'cf-connecting-ip', '9.9.9.9')::text, true);
$$;
create temp table tok (who text primary key, token text);
create function pg_temp.keep(p_who text, p_payload jsonb) returns void language sql as $$
  insert into tok values (p_who, p_payload ->> 'token') on conflict (who) do update set token = excluded.token;
$$;
create function pg_temp.as_(p_who text) returns void language sql as $$
  select pg_temp.hdr((select token from tok where who = p_who));
$$;
create function pg_temp.thread(p_phone text, p_post uuid) returns jsonb language sql as $$
  select post_detail(p_phone, p_post) -> 'thread';
$$;

select pg_temp.hdr(null);
select pg_temp.keep('w', register_account('كاتبة الخاطرة', '01000000591', null, '1111', null));
select pg_temp.keep('c', register_account('صاحب التعليق', '01000000592', null, '2222', null));
select pg_temp.keep('r', register_account('اللي بيرد', '01000000593', null, '3333', null));
select pg_temp.keep('o', register_account('حد تاني', '01000000594', null, '4444', null));

select pg_temp.as_('w');
create temp table p as select (post_create('01000000591', 'خاطرة للكل', 'public') ->> 'id')::uuid as id;
select pg_temp.as_('c');
select post_comment('01000000592', (select id from p), 'تعليق عادي');
create temp table c as select id from post_comments where body = 'تعليق عادي';

select pg_temp.as_('r');
create temp table sent as
  select post_comment_v2('01000000593', (select id from p), 'رد سري', (select id from c), true) as j;
select ok((select (j -> 'thread') @> '[{"body": "رد سري", "private": true}]'::jsonb from sent),
  'I see my private reply, marked private');
select is((select private_to from post_comments where body = 'رد سري'), '01000000592',
  'it is for the comment''s writer');
select is((select parent_id from post_comments where body = 'رد سري'), (select id from c),
  'shown under that comment');

select pg_temp.as_('c');
select ok(pg_temp.thread('01000000592', (select id from p)) @> '[{"body": "رد سري"}]'::jsonb,
  'the comment''s writer sees it');
select pg_temp.as_('w');
select ok(pg_temp.thread('01000000591', (select id from p)) @> '[{"body": "رد سري"}]'::jsonb,
  'the post''s writer sees it');
select pg_temp.as_('o');
select ok(not pg_temp.thread('01000000594', (select id from p)) @> '[{"body": "رد سري"}]'::jsonb,
  'nobody else sees it');
select is((post_detail('01000000594', (select id from p)) ->> 'comments')::int, 1,
  'nor counts it');
select is((select (x ->> 'comments')::int from jsonb_array_elements(posts_feed('01000000594') -> 'items') x
            where x ->> 'id' = (select id::text from p)), 1, 'in the feed either');

-- Notices: the comment's writer and the post's writer, nobody else.
select is((select count(*)::int from user_notifications where title like 'رد خاص%'
            and phone in ('01000000591', '01000000592')), 2, 'both are told');
select is((select count(*)::int from user_notifications where title like 'رد خاص%'
            and phone not in ('01000000591', '01000000592')), 0, 'only them');

select pg_temp.as_('c');
select throws_like($$select post_comment_v2('01000000592', (select id from p), 'لنفسي', (select id from c), true)$$,
  '%نفسك%', 'no private reply to myself');
select ok((select (post_comment_v2('01000000592', (select id from p), 'رد عادي', (select id from c)) -> 'thread')
             @> '[{"body": "رد عادي", "private": false}]'::jsonb), 'p_private off is a normal reply');

select * from finish();
rollback;

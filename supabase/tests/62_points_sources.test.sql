-- «مصادر النقاط» and points for «خواطر» (20270209000000_points_sources.sql). Run with: supabase test db
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(13);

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
create function pg_temp.pts(p_phone text) returns int language sql as $$
  select points from public.members where phone = p_phone;
$$;
create temp table t (n int primary key, id uuid, pts int);

select pg_temp.hdr(null);
select pg_temp.keep('a', register_account('كاتب', '01000000621', null, '1111', null));
select pg_temp.keep('b', register_account('قارئ', '01000000622', null, '2222', null));

select is((select count(*)::int from jsonb_array_elements(points_sources()) x where (x ->> 'on')::boolean),
  11, 'every source is on to start');

-- A post others can see: +5. A private one: nothing.
select pg_temp.as_('a');
insert into t select 0, null, pg_temp.pts('01000000621');
insert into t select 1, (post_create('01000000621', 'أول خاطرة', 'public') ->> 'id')::uuid, null;
select is(pg_temp.pts('01000000621') - (select pts from t where n = 0), 5, 'a public post pays 5');
select is(my_khawater_award('01000000621', 'post', (select id from t where n = 1)) ->> 'awarded', '5',
  'the app can read what the post paid');
select post_create('01000000621', 'ليّا بس', 'private');
select is(pg_temp.pts('01000000621') - (select pts from t where n = 0), 5, 'a private post pays nothing');

-- Comments: +3 once per post, nothing on my own post.
select pg_temp.as_('b');
insert into t select 2, null, pg_temp.pts('01000000622');
select post_comment('01000000622', (select id from t where n = 1), 'حلوة');
select post_comment('01000000622', (select id from t where n = 1), 'تاني');
select is(pg_temp.pts('01000000622') - (select pts from t where n = 2), 3, 'commenting pays 3, once per post');
select pg_temp.as_('a');
select post_comment('01000000621', (select id from t where n = 1), 'شكراً');
select is(pg_temp.pts('01000000621') - (select pts from t where n = 0), 5, 'no points for commenting on my own post');

-- Sharing a public post: +3 once.
select pg_temp.as_('b');
select is(post_share_award('01000000622', (select id from t where n = 1)) ->> 'awarded', '3', 'sharing pays 3');
select is(post_share_award('01000000622', (select id from t where n = 1)) ->> 'awarded', '0', 'once per post');

-- A source the admin turned off pays nothing, the action itself still works.
insert into settings (key, value) values ('points_on_post', '0'::jsonb)
  on conflict (key) do update set value = excluded.value;
select pg_temp.as_('a');
insert into t select 3, (post_create('01000000621', 'تانية', 'public') ->> 'id')::uuid, pg_temp.pts('01000000621');
select isnt((select id from t where n = 3), null, 'the post is still published');
select is(pg_temp.pts('01000000621') - (select pts from t where n = 0), 5, 'no points while «كتابة خاطرة» is off');
select is(my_khawater_award('01000000621', 'post', (select id from t where n = 3)) ->> 'on', 'false',
  'the app learns the source is off');

-- The gate covers every RPC: a check-in reason while check-in is off adds nothing.
insert into settings (key, value) values ('points_on_checkin', '0'::jsonb)
  on conflict (key) do update set value = excluded.value;
select set_config('fw.points_reason', 'checkin', true);
update members set points = points + 50 where phone = '01000000622';
select set_config('fw.points_reason', '', true);
select is(pg_temp.pts('01000000622') - (select pts from t where n = 2), 6, 'an increase from a source that is off is dropped');

-- «خواطر» points turn into money like the other activity points (comment 3 + share 3).
select is(public._convertible_points('01000000622'), 6, 'khawater points count toward the wallet');

select * from finish();
rollback;

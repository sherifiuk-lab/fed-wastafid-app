-- «شاهدها»: post views (20270203000000_khawater_views.sql). Run with: supabase test db
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(9);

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

select pg_temp.hdr(null);
select pg_temp.keep('w', register_account('كاتب المشاهدات', '01000000601', null, '1111', null));
select pg_temp.keep('v', register_account('مشاهد أول', '01000000602', null, '2222', null));

select pg_temp.as_('w');
create temp table pub as select (post_create('01000000601', 'للكل', 'public') ->> 'id') as id;
create temp table priv as select (post_create('01000000601', 'ليّا بس', 'private') ->> 'id') as id;
select is((post_detail('01000000601', (select id::uuid from pub)) ->> 'views')::int, 0, 'a new post has no views');

-- The writer's own views don't count.
select is((post_views_add('01000000601', jsonb_build_object((select id from pub), 3)) ->> (select id from pub))::int,
  0, 'my own views are not counted');

select pg_temp.as_('v');
select is((post_views_add('01000000602', jsonb_build_object((select id from pub), 2)) ->> (select id from pub))::int,
  2, 'each time on screen counts');
select is((post_views_add('01000000602', jsonb_build_object((select id from pub), 1)) ->> (select id from pub))::int,
  3, 'the same member again counts again');
select is((post_views_add('01000000602', jsonb_build_object((select id from pub), 500)) ->> (select id from pub))::int,
  13, 'at most 10 per post per call');
select is(post_views_add('01000000602', jsonb_build_object((select id from priv), 1)), '{}'::jsonb,
  'posts I may not see are ignored');
select is(post_views_add('01000000602', '{"x": 1, "not-a-uuid": 2}'::jsonb), '{}'::jsonb,
  'junk is ignored');
select is((select (x ->> 'views')::int from jsonb_array_elements(posts_feed('01000000602') -> 'items') x
            where x ->> 'id' = (select id from pub)), 13, 'the feed sends the views');
select throws_like($$select post_views_add('01000000601', '{}'::jsonb)$$, '%الجلسة%',
  'only for the signed-in member');

select * from finish();
rollback;

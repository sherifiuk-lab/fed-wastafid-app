-- «خواطر» pinned by the admin (20270212000000_khawater_pinned.sql). Run with: supabase test db
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(14);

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

select pg_temp.hdr(null);
create temp table tok as
  select register_account('مثبّت أول', '01000000631', null, '1111', null) ->> 'token' as token;

-- Five posts straight in the table (the daily limit is not what this tests).
insert into posts (author, body, visibility, created_at)
select '01000000631', 'خاطرة ' || g, case when g = 5 then 'private' else 'public' end,
       now() - make_interval(mins => g)
  from generate_series(1, 5) g;
create function pg_temp.p(p_n int) returns uuid language sql as $$
  select id from posts where body = 'خاطرة ' || p_n $$;

select pg_temp.admin(false);
select throws_like($$select admin_pin_post(pg_temp.p(1), true)$$, '%صلاحية%', 'members cannot pin');

select pg_temp.admin(true);
select is((admin_pin_post(pg_temp.p(1), true) ->> 'count')::int, 1, 'the admin pins one');
select admin_pin_post(pg_temp.p(2), true);
select is((admin_pin_post(pg_temp.p(3), true) ->> 'count')::int, 3, 'three pinned');
select throws_like($$select admin_pin_post(pg_temp.p(4), true)$$, '%٣ خواطر%', 'a fourth is refused');
select is((admin_pin_post(pg_temp.p(3), true) ->> 'count')::int, 3, 'pinning a pinned one again is fine');
select throws_like($$select admin_pin_post(pg_temp.p(5), true)$$, '%عامة%', 'a private post cannot be pinned');
select is((admin_pin_post(pg_temp.p(1), false) ->> 'count')::int, 2, 'unpin frees a place');
select is((admin_pin_post(pg_temp.p(4), true) ->> 'count')::int, 3, 'and another fits');
select is(jsonb_array_length(admin_posts('pinned') -> 'posts'), 3, 'the admin lists the pinned ones');
select ok((select bool_and((x ->> 'pinned')::boolean) from jsonb_array_elements(admin_posts('pinned') -> 'posts') x),
  'each marked pinned');

-- The member sees them, newest pin first; a hidden one drops out and frees its place.
select pg_temp.admin(false);
select pg_temp.hdr((select token from tok));
select is((select array_agg(x ->> 'body') from jsonb_array_elements(posts_pinned('01000000631')) x),
  array['خاطرة 4', 'خاطرة 3', 'خاطرة 2'], 'members see the pinned posts, newest pin first');
update posts set hidden_at = now() where id = pg_temp.p(4);
select is(jsonb_array_length(posts_pinned('01000000631')), 2, 'a hidden post leaves the pins');
select pg_temp.hdr(null);
select throws_like($$select posts_pinned('01000000631')$$, '%الجلسة%', 'only for the signed-in member');
select pg_temp.admin(true);
select is((admin_pin_post(pg_temp.p(1), true) ->> 'count')::int, 3, 'its place is free again');

select * from finish();
rollback;

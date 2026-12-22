-- «أقصى عدد خواطر بنقاط في اليوم» (20270221000000_khawater_posts_cap.sql). Run with: supabase test db
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(9);

create temp table acc as
  select register_account('كاتب', '01000000711', null, '1111', null) ->> 'token' as token;
select set_config('request.headers',
  json_build_object('x-fw-token', (select token from acc), 'cf-connecting-ip', '9.9.9.9')::text, true);

create temp table t (n int primary key, id uuid);
create temp table start as select points as pts from members where phone = '01000000711';
create function pg_temp.earned() returns int language sql as $$
  select m.points - (select pts from start) from public.members m where m.phone = '01000000711';
$$;
create function pg_temp.put(p_key text, p_value int) returns void language sql as $$
  insert into public.settings (key, value) values (p_key, to_jsonb(p_value))
    on conflict (key) do update set value = excluded.value;
$$;
create function pg_temp.post(p_n int) returns void language sql as $$
  insert into t select p_n, (post_create('01000000711', 'خاطرة رقم ' || p_n, 'public') ->> 'id')::uuid;
$$;

select pg_temp.put('khawater_daily_points_cap', 1000);
select pg_temp.post(1);
select pg_temp.post(2);
select pg_temp.post(3);
select is(pg_temp.earned(), 15, 'no limit on the number by default');

select pg_temp.put('khawater_daily_posts_cap', 4);
select pg_temp.post(4);
select is(pg_temp.earned(), 20, 'the 4th post is within a limit of 4');
select is(my_khawater_award('01000000711', 'post', (select id from t where n = 4)) ->> 'capped', 'false',
  'a paid post is not capped');
select pg_temp.post(5);
select isnt((select id from t where n = 5), null, 'the 5th is still published');
select is(pg_temp.earned(), 20, 'but pays nothing');
select is(my_khawater_award('01000000711', 'post', (select id from t where n = 5)) ->> 'capped', 'true',
  'and the app learns why');

-- Yesterday's posts do not count today.
update khawater_awards set created_at = now() - interval '2 days' where phone = '01000000711';
update posts set created_at = now() - interval '2 days' where author = '01000000711'; -- 5 posts a day at most
select pg_temp.post(6);
select is(pg_temp.earned(), 25, 'a new day pays again');

-- The points limit still applies on top.
select pg_temp.put('khawater_daily_points_cap', 5);
select pg_temp.post(7);
select is(pg_temp.earned(), 25, 'the daily points limit still holds');

select ok(not has_function_privilege('anon', 'public._khawater_award(text, text, uuid)', 'execute'),
  'members cannot call the award directly');

select * from finish();
rollback;

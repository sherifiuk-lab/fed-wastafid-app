-- One network can count at most 60 visits and 120 ad views a minute
-- (20270121000000_counter_rate_limit). Run with: supabase test db
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(8);

create function pg_temp.ip(p_ip text) returns void language sql as $$
  select set_config('request.headers', json_build_object('cf-connecting-ip', p_ip)::text, true);
$$;
create function pg_temp.visits() returns bigint language sql as $$
  select visits from community_counters where id = 1 $$;

select pg_temp.ip('10.1.0.1');
create temp table v0 as select pg_temp.visits() as n;
select record_visit() from generate_series(1, 75);
select is(pg_temp.visits() - (select n from v0), 60::bigint,
  'one network counts at most 60 visits a minute; the rest are ignored');
select lives_ok($$select record_visit()$$, 'a call above the limit is not an error');

select pg_temp.ip('10.1.0.2');
select record_visit();
select is(pg_temp.visits() - (select n from v0), 61::bigint, 'another network still counts');

update rate_hits set minute = minute - interval '1 minute';
select pg_temp.ip('10.1.0.1');
select record_visit();
select is(pg_temp.visits() - (select n from v0), 62::bigint, 'the next minute counts again');

select set_config('request.headers', '{}', true);
select record_visit() from generate_series(1, 70);
select is(pg_temp.visits() - (select n from v0), 132::bigint,
  'requests without an IP are never limited together');

-- Ad views -----------------------------------------------------------------
create temp table ad as
  with a as (insert into ads (url, title, status)
             values ('https://x/limit.jpg', 'إعلان اختبار الحد', 'published') returning id)
  select id from a;
select pg_temp.ip('10.1.0.3');
select record_ad_view((select id from ad)) from generate_series(1, 130);
select is((select views from ad_stats where ad_id = (select id from ad)), 120::bigint,
  'one network counts at most 120 ad views a minute');

select ok(not has_function_privilege('anon', 'public._rate_ok(text, integer)', 'execute'),
  'the browser cannot call _rate_ok');
select is(
  (select count(*)::int from information_schema.role_table_grants
    where table_name = 'rate_hits' and grantee in ('anon', 'authenticated')),
  0, 'the browser cannot read or write rate_hits');

select * from finish();
rollback;

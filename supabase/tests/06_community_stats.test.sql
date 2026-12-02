-- Community numbers for the home page (live counters since 20261205). Run with: supabase test db
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(6);

select set_config('request.headers', json_build_object('cf-connecting-ip', '9.9.9.1')::text, true);
select register_account('أحمد', '01000000001', null, '1111', null);
select register_account('بسمة', '01000000002', null, '2222', null);
insert into members (name, phone, invited_by) values ('جهة اتصال', '01000000003', 'أحمد (01000000001)');
select track_open('01000000001', null, 'device-stats-1');
select track_open('01000000002', null, 'device-stats-1');
select track_open('01000000001', null, 'device-stats-2');

select is((community_stats() ->> 'members')::int, 3, 'members counts every number in the community');
select is((community_stats() ->> 'registered')::int, 2, 'registered counts only accounts with a PIN');
create temp table v0 as select (community_stats() ->> 'visitors')::int as n;
select record_visit();
select record_visit();
select record_visit();
select is((community_stats() ->> 'visitors')::int - (select n from v0), 3,
  'visitors count every app open (refresh included), not link opens');
select ok(has_function_privilege('anon', 'public.community_stats()', 'execute'), 'visitors can read the numbers');
select ok((select prosecdef from pg_proc where proname = 'community_stats'), 'runs as security definer');
select is(array(select jsonb_object_keys(community_stats()) order by 1),
  array['members', 'online', 'registered', 'visitors'], 'counts only, no personal data');

select * from finish();
rollback;

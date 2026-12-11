-- Live clocks: the 30-day time also comes in whole seconds. Run with: supabase test db
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(5);

create function pg_temp.hdr(p_token text) returns void language sql as $$
  select set_config('request.headers',
                    json_build_object('x-fw-token', coalesce(p_token, ''), 'cf-connecting-ip', '9.9.9.9')::text, true);
$$;
create temp table tok as select register_account('أحمد', '01000000001', null, '1111', null) ->> 'token' as token;

-- 1 h 2 min 3 s on the app (10 min of it on ads) today, 1 h yesterday.
insert into activity_days (phone, day, app_seconds, ad_seconds) values
  ('01000000001', _cairo_today(), 3723, 600),
  ('01000000001', _cairo_today() - 1, 3600, 0);

select pg_temp.hdr((select token from tok));
create temp table l as select my_level('01000000001') as j;
select is((select (j ->> 'seconds')::bigint from l), 7923::bigint, 'level seconds = app + ad');
select is((select (j ->> 'app_seconds')::bigint from l), 7323::bigint, 'app seconds');
select is((select (j ->> 'ad_seconds')::bigint from l), 600::bigint, 'ad seconds');
select is((select (j ->> 'hours')::numeric from l), 2.2, 'hours unchanged (rounded to 0.1)');
select is((my_wallet('01000000001') ->> 'seconds')::bigint, 7923::bigint, 'the wallet has the same seconds');

select * from finish();
rollback;

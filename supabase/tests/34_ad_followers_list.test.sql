-- «متابعين الإعلانات»: the advertiser sees who follows them. Run with: supabase test db
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(5);

create function pg_temp.hdr(p_token text) returns void language sql as $$
  select set_config('request.headers',
                    json_build_object('x-fw-token', coalesce(p_token, ''), 'cf-connecting-ip', '9.9.9.9')::text, true);
$$;
create temp table tok (who text primary key, token text);
create function pg_temp.keep(p_who text, p_payload jsonb) returns void language sql as $$
  insert into tok values (p_who, p_payload ->> 'token') on conflict (who) do update set token = excluded.token;
$$;
create function pg_temp.t(p_who text) returns text language sql as $$ select token from tok where who = p_who $$;

select pg_temp.hdr(null);
select pg_temp.keep('ad', register_account('محل الأمل', '01000000001', null, '1111', null));
select pg_temp.keep('b', register_account('بسمة زكي علي', '01000000002', null, '2222', null));
select pg_temp.keep('c', register_account('كريم سامي', '01000000003', null, '3333', null));
update members set governorate = 'الجيزة' where phone in ('01000000002', '01000000003');
insert into members (name, phone) values ('رقم بس', '01000000009');
insert into follows (follower_phone, advertiser_phone) values
  ('01000000002', '01000000001'), ('01000000003', '01000000001'), ('01000000009', '01000000001');

select pg_temp.hdr(pg_temp.t('ad'));
select is(my_ad_followers('01000000001') ->> 'total', '2', 'registered followers only');
select is(my_ad_followers('01000000001') -> 'by_governorate' -> 0 ->> 'count', '2', 'counted per governorate');
select ok(not (my_ad_followers('01000000001') -> 'followers' -> 0 ? 'phone'), 'with no phone numbers');
select is(my_ad_followers('01000000001') -> 'followers' -> 0 ->> 'name' in ('بسمة زكي', 'كريم سامي'), true,
  'two names only');
select throws_ok($$select my_ad_followers('01000000002')$$, null, null, 'only my own followers');

select * from finish();
rollback;

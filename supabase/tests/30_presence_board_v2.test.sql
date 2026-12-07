-- «الأكتر التزامًا» v2: governorate or all of Egypt, first and second name, governorate, photo,
-- and ties broken by the minutes used. Run with: supabase test db
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(6);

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
select pg_temp.keep('a', register_account('أحمد علي حسن', '01000000001', null, '1111', null));
select pg_temp.keep('b', register_account('بسمة زكي', '01000000002', null, '2222', null));
select pg_temp.keep('c', register_account('كريم', '01000000003', null, '3333', null));
update members set governorate = 'الفيوم' where phone in ('01000000001', '01000000002');
update members set governorate = 'أسوان' where phone = '01000000003';

-- Same number of days for a and b; b used the app longer, so b is first.
insert into presence_days (phone, day, seconds, counted, streak) values
  ('01000000001', public._cairo_today(), 1800, true, 1),
  ('01000000002', public._cairo_today(), 2400, true, 1),
  ('01000000003', public._cairo_today(), 5000, true, 1);

select pg_temp.hdr(pg_temp.t('a'));
create temp table gov as select presence_leaderboard_v2('01000000001') as j;
select is((select jsonb_array_length(j -> 'top') from gov), 2, 'my governorate only');
select is((select j -> 'top' -> 0 ->> 'name' from gov), 'بسمة زكي', 'a tie on days goes to the longer use');
select is((select j -> 'top' -> 1 ->> 'rank' from gov), '2', 'ranks are 1, 2… not all 1');
select is((select j -> 'top' -> 1 ->> 'name' from gov), 'أحمد علي', 'first and second name only');

create temp table eg as select presence_leaderboard_v2('01000000001', 'country') as j;
select is((select j -> 'top' -> 0 ->> 'governorate' from eg), 'أسوان', 'all of Egypt, with the governorate');
select is((select j -> 'me' ->> 'rank' from eg), '3', 'my place in all of Egypt');

select * from finish();
rollback;

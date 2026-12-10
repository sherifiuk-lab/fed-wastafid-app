-- «مستواك»: real time in the app and on ads, anti-cheat, levels and admin control. Run with: supabase test db
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(14);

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
select pg_temp.keep('a', register_account('أحمد علي', '01000000001', null, '1111', null));
select pg_temp.keep('b', register_account('بسمة زكي', '01000000002', null, '2222', null));

select pg_temp.hdr(pg_temp.t('a'));
select is((activity_ping('01000000001', 'device-aaaa-1111', 300, 120) ->> 'app')::int, 300,
  'the first ping counts up to 6 minutes');
select is((activity_ping('01000000001', 'device-aaaa-1111', 300, 0) ->> 'credited')::int, 10,
  'never more than the time that really passed since the last ping');
select is((activity_ping('01000000001', 'device-aaaa-1111', 300, 500) ->> 'ad')::int, 120 + 10,
  'ad time is never more than the time that passed either');

-- Another member on the same phone is not counted; nor is a second phone in the same week.
select pg_temp.hdr(pg_temp.t('b'));
select is(activity_ping('01000000002', 'device-aaaa-1111', 60, 0) ->> 'reason', 'device',
  'one device counts for one member');
select pg_temp.hdr(pg_temp.t('a'));
select is(activity_ping('01000000001', 'device-bbbb-2222', 60, 0) ->> 'reason', 'other_device',
  'a second phone the same week does not count');
select throws_ok($$select activity_ping('01000000002', 'device-cccc-3333', 60, 0)$$, null, null,
  'only for my own account');

-- The daily cap.
update activity_days set app_seconds = 240 * 60 - 5, last_ping_at = now() - interval '1 hour'
 where phone = '01000000001';
select is((activity_ping('01000000001', 'device-aaaa-1111', 300, 0) ->> 'credited')::int, 5,
  'nothing past the daily cap');

-- Levels: 5 hours and 5 followers = level 2.
select is(my_level('01000000001') #>> '{level,level}', '1', 'everyone starts at level 1');
insert into members (name, phone, pin_hash) select 'عضو ' || g, '0109000000' || g, 'x' from generate_series(0, 4) g;
insert into member_follows (follower, followee) select '0109000000' || g, '01000000001' from generate_series(0, 4) g;
insert into activity_days (phone, day, app_seconds, ad_seconds)
values ('01000000001', _cairo_today() - 1, 3600, 1800) on conflict do nothing;
select is(my_level('01000000001') #>> '{level,name}', 'نشيط', 'hours (ads count twice) and followers raise the level');
select is(jsonb_array_length(my_level('01000000001') -> 'week'), 7, 'with the last 7 days');
select is(my_level('01000000001') #>> '{next,level}', '3', 'and what the next level needs');

-- Admin.
insert into auth.users (id, email) values ('00000000-0000-4000-8000-0000000000aa', 'boss@example.com')
on conflict do nothing;
insert into admins (user_id) values ('00000000-0000-4000-8000-0000000000aa') on conflict do nothing;
select set_config('request.jwt.claims',
  json_build_object('sub', '00000000-0000-4000-8000-0000000000aa', 'role', 'authenticated')::text, true);
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-0000000000aa', true);
select admin_save_level(2, 'نشيط جدًا', '⚡', 1, 0);
select admin_level_settings(true, 120, 30);
select is(admin_levels() -> 'settings' ->> 'app_cap_minutes', '120', 'the admin sets the daily caps');
select admin_reset_level_device('01000000001');
select set_config('request.jwt.claims', '{}', true);
select set_config('request.jwt.claim.sub', '', true);
select pg_temp.hdr(pg_temp.t('a'));
select ok((activity_ping('01000000001', 'device-bbbb-2222', 10, 0) ->> 'ok')::boolean,
  'after the admin frees the device, the new phone counts');
select throws_like($$select admin_levels()$$, '%صلاحية%', 'admins only');

select * from finish();
rollback;

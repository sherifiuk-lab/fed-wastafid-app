-- Who uses the app / the site, and members on two devices (20270220000000_admin_devices).
-- Run with: supabase test db
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(13);

insert into members (name, phone, pin_hash) values
  ('أحمد علي', '01000000001', 'x'), ('بسمة زكي', '01000000002', 'x'), ('كريم سمير', '01000000003', 'x');
create function pg_temp.id(p text) returns uuid language sql as $$ select id from members where phone = p $$;
insert into app_versions (device, member_id, platform, app, last_at) values
  ('dev-a-app-1', pg_temp.id('01000000001'), 'android', '1.0.9', now() - interval '3 days'),
  ('dev-a-web-1', pg_temp.id('01000000001'), 'web', '', now() - interval '1 hour'),
  ('dev-b-pwa-1', pg_temp.id('01000000002'), 'pwa', '', now() - interval '2 hours'),
  ('dev-b-web-1', pg_temp.id('01000000002'), 'web', '', now() - interval '5 hours'),
  ('dev-c-app-1', pg_temp.id('01000000003'), 'ios', '1.0.9', now() - interval '4 hours'),
  ('dev-guest-1', null, 'web', '', now()),
  ('dev-old-001', pg_temp.id('01000000003'), 'pwa', '', now() - interval '40 days');
insert into activity_devices (phone, device_id, bound_at) values
  ('01000000001', 'dev-a-app-1', now() - interval '3 days'),
  ('01000000002', 'dev-b-pwa-1', now() - interval '2 days'),
  ('01000000003', 'dev-c-app-1', now() - interval '1 day');
insert into activity_days (phone, day, app_seconds, last_ping_at) values
  ('01000000001', _cairo_today() - 3, 100, now() - interval '3 days'),
  ('01000000002', _cairo_today(), 100, now() - interval '1 hour');

select throws_like($$select admin_two_devices()$$, '%صلاحية%', 'two devices: admins only');
select throws_like($$select admin_app_usage()$$, '%صلاحية%', 'usage: admins only');
select ok(not has_function_privilege('anon', 'public.admin_two_devices()', 'execute')
  and not has_function_privilege('anon', 'public.admin_app_usage(text, text, integer, integer)', 'execute'),
  'visitors cannot call them');

insert into auth.users (id, email) values ('00000000-0000-4000-8000-0000000000aa', 'boss@example.com')
on conflict do nothing;
insert into admins (user_id) values ('00000000-0000-4000-8000-0000000000aa') on conflict do nothing;
select set_config('request.jwt.claims',
  json_build_object('sub', '00000000-0000-4000-8000-0000000000aa', 'role', 'authenticated')::text, true);
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-0000000000aa', true);

select is(jsonb_array_length(admin_two_devices()), 2, 'only members with a second device are listed');
select is(admin_two_devices() #>> '{0,phone}', '01000000001', 'the one whose time stopped comes first');
select is((admin_two_devices() #>> '{0,bound_kind}') || '>' || (admin_two_devices() #>> '{0,other_kind}'),
  'app>web', 'with the counted device and the other one');
select is(admin_two_devices() #>> '{1,stopped}', 'false', 'time still counted on the first device: not stopped');
select admin_reset_level_device('01000000001');
select is(jsonb_array_length(admin_two_devices()), 1, 'a freed member leaves the list');
update activity_devices set bound_at = now() - interval '8 days';
select is(jsonb_array_length(admin_two_devices()), 0, 'after 7 days the device moves by itself');

select is(admin_app_usage() ->> 'members', '3', 'every member seen in 30 days');
select is(admin_app_usage() -> 'kinds',
  '{"app": {"members": 2, "visitors": 0}, "pwa": {"members": 1, "visitors": 0}, "web": {"members": 2, "visitors": 1}}'::jsonb,
  'members and visitors by kind; old opens are left out');
select is(admin_app_usage('web') #>> '{rows,0,phone}', '01000000001', 'the list of one kind, newest first');
select is(admin_app_usage('app', 'كريم') ->> 'total', '1', 'searched by name');

select * from finish();
rollback;

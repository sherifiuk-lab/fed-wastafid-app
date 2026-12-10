-- «أونلاين دلوقتي» in the admin: who used the app in the last minutes, their photos, and a
-- notice to one member. Admins only. Run with: supabase test db
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(10);

create function pg_temp.as_user(p_sub text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', coalesce(p_sub, ''), true),
         set_config('request.jwt.claims',
                    case when p_sub is null then '' else json_build_object('sub', p_sub, 'role', 'authenticated')::text end, true);
$$;
create function pg_temp.hdr(p_token text) returns void language sql as $$
  select set_config('request.headers', json_build_object('x-fw-token', coalesce(p_token, ''))::text, true);
$$;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000ad', 'admin@test.local'),
  ('00000000-0000-0000-0000-0000000000b0', 'someone@test.local');
insert into admins (user_id) values ('00000000-0000-0000-0000-0000000000ad');

select pg_temp.hdr(null);
select register_account('منى علي', '01011111111', null, '1234', null);
select register_account('سعيد', '01022222222', null, '1234', null);
select register_account('هالة', '01033333333', null, '1234', null);
update members set governorate = 'الجيزة', avatar = 'data:image/png;base64,AAAA' where phone = '01011111111';

-- منى used the app a minute ago, سعيد twenty minutes ago, هالة not today.
insert into activity_days (phone, day, app_seconds, last_ping_at) values
  ('01011111111', _cairo_today(), 600, now() - interval '1 minute'),
  ('01022222222', _cairo_today(), 600, now() - interval '20 minutes');
insert into online_devices (device_id, seen_at) values
  ('device-aaaa-1111', now()), ('device-bbbb-2222', now()), ('device-cccc-3333', now());

-- Not for members or other signed-in users ---------------------------------------
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b0');
select throws_like($$select admin_online_members()$$, 'لا تملك صلاحية%', 'only admins see who is online');
select throws_like($$select admin_notify_member('01011111111', 'أهلاً', '')$$, 'لا تملك صلاحية%',
  'only admins send a notice to one member');

-- The admin ------------------------------------------------------------------------
select pg_temp.as_user('00000000-0000-0000-0000-0000000000ad');
create temp table o as select admin_online_members(5) as j;
select is((select jsonb_array_length(j -> 'members') from o), 1, 'only members active in the last 5 minutes');
select is((select j -> 'members' -> 0 ->> 'name' from o), 'منى علي', 'with their name');
select is((select j -> 'members' -> 0 ->> 'governorate' from o), 'الجيزة', 'and governorate');
select is((select (j -> 'members' -> 0 ->> 'has_avatar')::boolean from o), true, 'the photo is not in the list, only that there is one');
select is((select (j ->> 'visitors')::int from o), 2, 'devices online minus members = visitors without an account');
select is(jsonb_array_length(admin_online_members(30) -> 'members'), 2, 'a wider window shows more');

select is(admin_member_avatars(array[(select id from members where phone = '01011111111')]) ->>
            (select id::text from members where phone = '01011111111'),
          'data:image/png;base64,AAAA', 'photos are asked separately, by id');

select admin_notify_member('01011111111', '  أهلاً بيك  ', 'عرض جديد النهارده');
select ok(exists (select 1 from user_notifications
                   where phone = '01011111111' and kind = 'system' and push
                     and title = 'أهلاً بيك' and body = 'عرض جديد النهارده'),
  'the notice reaches that member (title tidied), with a push');

select * from finish();
rollback;

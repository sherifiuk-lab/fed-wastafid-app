-- Admin powers (HANDOFF §6.1 RLS, §6.2 admin RPCs): only accounts in `admins` can read
-- members or change ads, rewards, settings; member actions behave. Run with: supabase test db
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(32);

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
update members set governorate = 'الجيزة' where phone = '01011111111';

-- Who is an admin -------------------------------------------------------------
select pg_temp.as_user('00000000-0000-0000-0000-0000000000ad');
select ok(is_admin(), 'a user in admins is an admin');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000b0');
select ok(not is_admin(), 'any other signed-in user is not');
select throws_like($$select admin_registered()$$, 'لا تملك صلاحية%', 'non-admins cannot list members');
select throws_like($$select admin_member_action('01022222222', 'ban', 1, '')$$, 'لا تملك صلاحية%',
  'non-admins cannot ban');

-- RLS as the signed-in non-admin ---------------------------------------------------
set local role authenticated;
select is((select count(*)::int from members), 0, 'non-admins see no members');
select is((select count(*)::int from member_sessions), 0, 'or sessions');
update settings set value = '99' where key = 'daily_points_cap';
reset role;
select is((select value from settings where key = 'daily_points_cap'), '20'::jsonb, 'the update was ignored by RLS');
set local role authenticated;
select throws_like($$insert into ads (url) values ('https://x/a.jpg')$$, '%row-level security%', 'cannot add ads');
select ok((select count(*) from settings) > 0, 'settings stay readable');
reset role;

-- RLS as the admin --------------------------------------------------------------------
select pg_temp.as_user('00000000-0000-0000-0000-0000000000ad');
set local role authenticated;
select is((select count(*)::int from members), 3, 'the admin sees every member');
select lives_ok($$update settings set value = '25' where key = 'daily_points_cap'$$, 'the admin changes settings');
select lives_ok($$insert into ads (url, title, sort_order) values ('https://x/a.jpg', 'إعلان', 1)$$, 'the admin adds an ad');
select lives_ok($$insert into rewards (title, points) values ('جايزة', 3)$$, 'the admin adds a reward');
select lives_ok(
  $$insert into reward_secrets (reward_id, prize_codes) select id, 'X' from rewards where title = 'جايزة'
    on conflict (reward_id) do update set prize_codes = excluded.prize_codes$$,
  'the admin sets prize codes');
select lives_ok($$update members set is_new = false where is_new$$, 'the admin marks numbers as seen');
select lives_ok($$delete from admin_notifications where created_at >= '1970-01-01'$$, 'the admin clears notifications');
reset role;
select is((select value from settings where key = 'daily_points_cap'), '25'::jsonb, 'setting saved');

-- Registered list: search, governorate, paging ---------------------------------------------
select is((admin_registered('', '', 0, 50) ->> 'total')::int, 3, 'three registered members');
select is((admin_registered('منى', '', 0, 50) ->> 'total')::int, 1, 'search by name');
select is((admin_registered('0102', '', 0, 50) ->> 'total')::int, 1, 'search by phone');
select is((admin_registered('', 'الجيزة', 0, 50) ->> 'total')::int, 1, 'filter by governorate');
select is(jsonb_array_length(admin_registered('', '', 1, 1) -> 'rows'), 1, 'paging returns one row');

-- Member actions ------------------------------------------------------------------------
select lives_ok($$select admin_member_action('01011111111', 'ban', 3, 'سبام')$$, 'ban for 3 days');
select is((select count(*)::int from member_sessions where phone = '01011111111'), 0, 'a ban signs the member out');
select is((admin_registered('', '', 0, 50) ->> 'banned')::int, 1, 'counted as banned');
select alike(login_account('01011111111', '1234') ->> 'error', 'حسابك موقوف مؤقتاً لحد % — سبام', 'login shows the ban');
select lives_ok($$select admin_member_action('01011111111', 'unban')$$, 'unban');
select ok(login_account('01011111111', '1234') ? 'token', 'the member can log in again');
select lives_ok($$select admin_member_action('01022222222', 'reset_pin')$$, 'reset PIN');
select is(account_status('01022222222'), '{"exists": true, "has_pin": false}'::jsonb,
  'after a reset the number has no PIN (owner picks a new one)');
select lives_ok($$select admin_member_action('01033333333', 'delete')$$, 'delete');
select is((select count(*)::int from members where phone = '01033333333'), 0, 'the member is gone');

select * from finish();
rollback;

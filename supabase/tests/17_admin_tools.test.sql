-- Admin tools: adjust a member's points, message every member.
-- Run with: supabase test db
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(12);
-- Whatever the hour these run at.
update settings set value = '0'::jsonb where key = 'push_quiet_default';

create function pg_temp.admin(p_on boolean) returns void language sql as $$
  select set_config('request.jwt.claim.sub', case when p_on then '00000000-0000-0000-0000-0000000000ad' else '' end, true),
         set_config('request.jwt.claims',
                    case when p_on then '{"sub":"00000000-0000-0000-0000-0000000000ad","role":"authenticated"}' else '' end, true);
$$;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000ad', 'admin@test.local');
insert into admins (user_id) values ('00000000-0000-0000-0000-0000000000ad');
select set_config('request.headers', '{"cf-connecting-ip":"9.9.9.9"}', true);
update settings set value = '1'::jsonb where key = 'welcome_points';
select register_account('أحمد', '01000000101', null, '1111', null);
select register_account('بسمة', '01000000102', null, '2222', null);
insert into members (name, phone) values ('رقم مش مسجل', '01000000103');
delete from user_notifications;

-- 1. Points --------------------------------------------------------------------------------------
select throws_like($$select admin_adjust_points('01000000101', 50, '')$$, '%صلاحية%', 'members can''t give points');
select pg_temp.admin(true);
select is(admin_adjust_points('01000000101', 50, 'جايزة المسابقة'), 51, 'the admin adds points');
select is((select title || ' / ' || body from user_notifications where phone = '01000000101' and kind = 'points'),
  '🎁 +50 نقطة من الإدارة / جايزة المسابقة', 'the member is told why');
select is(admin_adjust_points('01000000101', -21, ''), 30, 'and can take points');
select throws_like($$select admin_adjust_points('01000000101', -31, '')$$, '%مايقلّش عن صفر%',
  'never below zero');
select throws_like($$select admin_adjust_points('01000000101', 0, '')$$, '%عدد نقاط صحيح%', 'zero is refused');
select throws_like($$select admin_adjust_points('01099999999', 5, '')$$, '%غير موجود%', 'unknown member');

-- 2. Broadcast -----------------------------------------------------------------------------------
delete from user_notifications;
select is(admin_broadcast('عرض النهارده', 'خصم على كل الكروت'), 2, 'every registered member gets it');
select ok(not exists (select 1 from user_notifications where phone = '01000000103'),
  'numbers that never registered don''t');
select ok((select bool_and(push and push_at <= now() + interval '1 second') from user_notifications),
  'it reaches the phone, the first 100 at once');
select throws_like($$select admin_broadcast('   ', 'x')$$, '%عنوان%', 'a title is required');
select pg_temp.admin(false);
select throws_like($$select admin_broadcast('x', 'y')$$, '%صلاحية%', 'members can''t broadcast');

select * from finish();
rollback;

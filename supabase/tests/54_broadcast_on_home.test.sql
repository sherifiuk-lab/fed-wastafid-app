-- Admin notice also on Home: admin_broadcast_v3 marks the notice with data.home when asked.
-- Run with: supabase test db
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(11);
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
select register_account('أحمد', '01000000101', null, '1111', null);
select register_account('بسمة', '01000000102', null, '2222', null);
delete from user_notifications;

select throws_like($$select admin_broadcast_v3('x', 'y', null, true)$$, '%صلاحية%', 'members can''t broadcast');
select pg_temp.admin(true);
select is(admin_broadcast_v3('عرض النهارده', 'خصم على كل الكروت'), 2, 'every registered member gets it');
select ok((select bool_and(not (data ? 'home')) from user_notifications),
  'without the option it is a plain notice, as before');
delete from user_notifications;
select is(admin_broadcast_v3('مسابقة جديدة', 'ادخل شوفها', null, true), 2, 'with the option too');
select ok((select bool_and((data ->> 'home')::boolean and data ->> 'route' = '/notifications')
             from user_notifications),
  'the notice is marked for Home');
select ok((select bool_and(push and push_at <= now() + interval '1 second') from user_notifications),
  'and it still reaches the phone in the usual waves');
delete from user_notifications;
select is(admin_broadcast_v3('كوبونات جديدة', '', null, true, 'coupons', 'شوف الكوبونات'), 2, 'with a button');
select is((select data -> 'button' from user_notifications limit 1),
  '{"action": "coupons", "label": "شوف الكوبونات"}'::jsonb, 'the card gets the button and its wording');
select throws_like($$select admin_broadcast_v3('x', '', null, true, 'delete_everything')$$, '%مش معروف%',
  'only the app''s own buttons');
select throws_like($$select admin_broadcast_v3('x', '', null, true, 'link', '', 'javascript:alert(1)')$$,
  '%https%', 'a link must be https');
select throws_like($$select admin_broadcast_v3('x', '', null, true, 'advertiser')$$, '%المعلن%',
  'the advertiser button needs an advertiser');

select * from finish();
rollback;

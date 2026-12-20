-- «ميزانية الشهر» above 9 999 ج (20270218000000_month_budget_limit.sql).
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(4);

insert into auth.users (id, email) values ('00000000-0000-4000-8000-0000000000ab', 'boss2@example.com')
on conflict do nothing;
insert into admins (user_id) values ('00000000-0000-4000-8000-0000000000ab') on conflict do nothing;
select set_config('request.jwt.claims',
         json_build_object('sub', '00000000-0000-4000-8000-0000000000ab', 'role', 'authenticated')::text, true),
       set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-0000000000ab', true);

-- 12 000 ج = 1 200 000 piasters: refused before, saved now.
select lives_ok($$select admin_monetize_settings(true, 200, 1000, 200, 3, 50, 7, 1200000)$$,
  '12 000 ج is accepted');
select is((select (value #>> '{}')::bigint from settings where key = 'monetize_month_budget'), 1200000::bigint,
  'and saved');
select lives_ok($$select admin_monetize_settings(true, 200, 1000, 200, 3, 50, 7, 100000000)$$,
  'up to 1 000 000 ج');
select throws_ok($$select admin_monetize_settings(true, 200, 1000, 200, 3, 50, 7, 100000001)$$,
  '22023', 'في رقم مش صح في الإعدادات', 'more than that is a typo');

select * from finish();
rollback;

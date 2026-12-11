-- One «سؤال النهارده» notice a day for every member. Run with: supabase test db
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(5);

insert into members (phone, name, pin_hash) values
  ('01000000471', 'سارة', 'x'), ('01000000472', 'منى', 'x')
on conflict do nothing;
delete from daily_question_notices where day = _cairo_today();

select cmp_ok(send_daily_question_notice(true), '>=', 2, 'today''s question goes to every member');
select is((select count(*)::int from user_notifications
            where phone = '01000000471' and data ->> 'route' = '/khawater'), 1, 'one notice per member');
select is((select body from user_notifications where phone = '01000000471' and data ->> 'route' = '/khawater'),
          (select body from daily_questions where id = _question_for(_cairo_today())), 'with the question');
select is(send_daily_question_notice(true), 0, 'a second run sends nothing');
select is((select count(*)::int from daily_question_notices where day = _cairo_today()), 1, 'one row for today');

select * from finish();
rollback;

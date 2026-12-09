-- «سؤال النهارده» run by the admin. Run with: supabase test db
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(7);

-- Act as an admin (is_admin() reads the JWT and the admins table).
insert into auth.users (id, email) values ('00000000-0000-4000-8000-0000000000aa', 'boss@example.com')
on conflict do nothing;
insert into admins (user_id) values ('00000000-0000-4000-8000-0000000000aa') on conflict do nothing;
select set_config('request.jwt.claims',
  json_build_object('sub', '00000000-0000-4000-8000-0000000000aa', 'role', 'authenticated')::text, true);
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-0000000000aa', true);

select is(admin_daily_questions() -> 'today' ->> 'id', _question_for(_cairo_today())::text,
  'today''s question is the one members see');

-- A question set for today wins.
select admin_save_question(null, 'رمضان كريم 🌙 إيه أكتر حاجة بتحبها في رمضان؟', true, _cairo_today());
select is(admin_daily_questions() -> 'today' ->> 'body', 'رمضان كريم 🌙 إيه أكتر حاجة بتحبها في رمضان؟',
  'a question for today shows today');
select is((select show_on from daily_questions where body like 'رمضان كريم%'), _cairo_today(), 'with its day');

-- «اللي بعده» moves on.
select admin_save_question((select id from daily_questions where body like 'رمضان كريم%'),
  'رمضان كريم 🌙 إيه أكتر حاجة بتحبها في رمضان؟', true, null);
create temp table before_skip as select _question_for(_cairo_today()) as id;
select isnt(admin_skip_question() -> 'today' ->> 'id', (select id::text from before_skip),
  '«اللي بعده» moves today on');

select throws_like($$select admin_save_question(null, 'لا', true, null)$$, '%١٥٠%', 'questions are 3–150 characters');
select throws_like($$select admin_save_question(null, 'إيه أحلى حاجة حصلتلك النهارده؟', true, null)$$,
  '%موجود%', 'no duplicates');

-- Members cannot touch it.
select set_config('request.jwt.claims', '{}', true);
select set_config('request.jwt.claim.sub', '', true);
select throws_like($$select admin_daily_questions()$$, '%صلاحية%', 'admins only');

select * from finish();
rollback;

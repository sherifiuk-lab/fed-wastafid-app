-- «🎵 أضف صوت». Run with: supabase test db
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(17);

delete from sounds;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000aa', 'boss@example.test');
insert into admins (user_id) values ('00000000-0000-0000-0000-0000000000aa');

select is(sounds_list(), '[]'::jsonb, 'an empty list, not null');
select throws_ok($$select admin_sounds()$$, 'لا تملك صلاحية تنفيذ هذه العملية', 'only the admin sees the whole list');
select throws_ok($$select admin_request_sound('mp3')$$, 'لا تملك صلاحية تنفيذ هذه العملية', 'only the admin uploads');
select throws_ok($$select admin_add_sound('x', '', 'dua', 'https://x.test/a.mp3', 30000)$$,
  'لا تملك صلاحية تنفيذ هذه العملية', 'only the admin adds');
select ok(not has_function_privilege('anon', 'public.admin_add_sound(text, text, text, text, integer, text)', 'execute'),
  'visitors cannot call it');
select ok(not has_table_privilege('anon', 'public.sounds', 'select'), 'the table itself is closed');

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000aa","role":"authenticated"}', true);

select throws_ok($$select admin_request_sound('exe')$$, 'نوع الملف غير مدعوم', 'mp3 and m4a only');
create temp table p as select admin_request_sound('MP3') as path;
select matches((select path from p), '^admin/[0-9a-f-]{36}\.mp3$', 'a one-time admin path');
select ok(claim_media_upload((select path from p), 1000, 'audio/mpeg'), 'the upload of a sound is accepted');
insert into ad_upload_tickets (path, phone) values ('members/0f8fad5b-d9cb-469f-a165-70867728950e.mp3', '01000000001');
select throws_ok($$select claim_media_upload('members/0f8fad5b-d9cb-469f-a165-70867728950e.mp3', 1000, 'audio/mpeg')$$,
  'نوع الملف غير مدعوم', 'a member cannot upload a sound');

select throws_ok($$select admin_add_sound(' ', '', 'dua', 'https://x.test/a.mp3', 30000)$$, 'اكتب اسم المقطع', 'a name is needed');
select lives_ok($$select admin_add_sound('دعاء السفر', 'قارئ', 'dua', 'https://x.test/' || (select path from p), 38000, 'بإذن صاحبه')$$,
  'the admin adds one');
select is(sounds_list() -> 0 ->> 'title', 'دعاء السفر', 'members see it');
select ok(exists (select 1 from _media_used() u where u.path = (select path from p)), 'the cleanup keeps its file');

select lives_ok($$select admin_hide_sound((select id from sounds), true)$$, 'hide');
select is(sounds_list(), '[]'::jsonb, 'a hidden one is not offered');
insert into sounds (builtin, title, category, url, duration_ms) values ('b1', 'مدمج', 'music', 'https://x.test/b.m4a', 9000);
select admin_delete_sound(id) from sounds;
select results_eq($$select builtin, hidden from sounds$$, $$values ('b1', true)$$,
  'deleted for good, except one that came with the app: hidden');

select * from finish();
rollback;

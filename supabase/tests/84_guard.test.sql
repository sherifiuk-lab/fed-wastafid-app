-- «الحماية»: words, pictures, and what a broadcast leaves on its clips (20270308000000_guard.sql).
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(48);

create function pg_temp.as_(p_who text) returns void language plpgsql as $$
begin
  perform set_config('request.headers', json_build_object(
    'x-fw-token', coalesce((select token from tok where who = p_who), ''), 'cf-connecting-ip', '9.9.9.7')::text, true);
end $$;
create temp table tok (who text primary key, token text);
select pg_temp.as_('');
insert into tok select 'h', register_account('متجر النور', '01000000841', null, '1111', null) ->> 'token';
insert into tok select 'a', register_account('منى علي', '01000000842', null, '2222', null) ->> 'token';
update members set can_advertise = true where phone = '01000000841';
update settings set value = '1'::jsonb where key = 'live_on';

-- The words.
select is(_plain('  أهـــلاً   يا كُـلّ النااااس!! '), 'اهلا يا كل الناس', 'one form for a sentence');
select is(_bad_word(x.t), x.w, 'bad: ' || x.t) from (values
  ('يا ابن الكلب', 'ابن الكلب'), ('كُسـمك', 'كسمك'), ('ك س م ك', 'كسمك'), ('يا كسسسمك', 'كسمك'),
  ('والمتناكة دي', 'متناك*'), ('انت خول', 'خول'), ('kosomak', 'kosomak')) x (t, w);
select is(_bad_word(t), null, 'fine: ' || t) from unnest(array[
  'كسر الباب', 'خولة جت', 'بحب الكسل', 'زبون وزبدة', 'متنازل عن حقي', 'هيجيلك بكرة', 'الف مبروك كسبت',
  'علقت اليافطة', 'فين زبر الأولين', 'كسوة العيد', 'صباح الخير', '', '😀 !!']) t;

select pg_temp.as_('a');
select throws_ok($$select post_create('01000000842', 'يا ولاد الكلب', 'public')$$, 'P0001',
  'فيه كلام مش مسموح بيه: «ولاد الكلب»، شيله وجرّب تاني', 'a post says which word');
create temp table p as select (post_create('01000000842', 'صباح الخير', 'public') ->> 'id')::uuid as id;
select throws_ok($$select post_comment('01000000842', (select id from p), 'انت خول')$$, 'P0001', null, 'a comment');
select throws_ok($$select post_update('01000000842', (select id from p), 'انت خول', 'public')$$, 'P0001', null, 'a change');
select pg_temp.as_('h');
select throws_ok($$select live_start('01000000841', 'بث سكس')$$, 'P0001', null, 'a broadcast''s title');
create temp table s as select (live_start('01000000841', 'عروض') ->> 'id')::uuid as id;
update live_streams set status = 'live', started_at = now() - interval '5 minutes' where id = (select id from s);
select throws_ok($$select live_poll('01000000841', (select id from s), 'مين؟', array['تمام', 'خول'])$$, 'P0001', null, 'a choice in a question');
select pg_temp.as_('a'); select live_join('01000000842', (select id from s));
select throws_ok($$select live_comment('01000000842', (select id from s), 'يا ابن الكلب')$$, 'P0001', null, 'a comment in a broadcast');
select live_comment('01000000842', (select id from s), 'السعر كام');
select live_react('01000000842', (select id from s), 'heart', 5);
update settings set value = '0'::jsonb where key = 'guard_words_on';
select lives_ok($$select post_comment('01000000842', (select id from p), 'انت خول')$$, 'the admin may turn it off');
update settings set value = '1'::jsonb where key = 'guard_words_on';

-- The admin's list.
select throws_ok($$select admin_guard()$$, 'P0001', null, 'the page is for the admin');
select throws_ok($$select admin_bad_words_add('x')$$, 'P0001', null, 'and so is the list');
insert into auth.users (id, email) values ('00000000-0000-0000-0000-000000000841', 'guard@test') on conflict do nothing;
insert into admins (user_id) values ('00000000-0000-0000-0000-000000000841') on conflict do nothing;
select set_config('request.jwt.claims', '{"sub": "00000000-0000-0000-0000-000000000841", "role": "authenticated"}', true);
select is(admin_bad_words_add(E'بطيخه، شمام*\nبطيخه\n خول '), 2, 'several at once; what is there stays');
select is(admin_bad_word_try('البطّيخة دي'), 'بطيخه', 'a new word works');
select is(admin_bad_word_try('شمامات'), 'شمام*', 'a star takes what goes on');
select admin_bad_word_remove('بطيخه');
select is(admin_bad_word_try('البطيخة دي'), null, 'taken out');
select ok(admin_guard() -> 'words' ? 'شمام*', 'the list');

-- Pictures.
select pg_temp.as_('a');
create temp table f as select request_post_photo('01000000842') as path;
select is(media_look('members/none.jpg'), 'no', 'not any path');
select is(media_look((select path from f)), 'look', 'a fresh one is looked at');
select media_refused((select path from f));
select is(media_look((select path from f)), 'no', 'refused: no more');
select throws_ok($$select claim_media_upload((select path from f), 5, 'image/jpeg')$$, 'P0001', null, 'nor may it go up');
select is(admin_guard() -> 'refused' -> 0 ->> 'name', 'منى علي', 'the admin sees who');
update settings set value = '0'::jsonb where key = 'guard_media_on';
select is(media_look('x'), 'off', 'off');
update settings set value = '1'::jsonb where key = 'guard_media_on';

-- A clip keeps the numbers of its broadcast.
select live_shared('01000000842', (select id from s)); select live_shared('01000000842', (select id from s));
select pg_temp.as_('h');
create temp table c as select live_clip('01000000841', (select id from s),
  'https://x.supabase.co/storage/v1/object/public/ads/' || request_story_media('01000000841', 'mp4'), 720, 1280, '') as id;
select is((select live_stats - 'stream' - 'at' from posts where id = (select id from c)),
  '{"viewers": 1, "taps": 5, "comments": 1, "shares": 1}'::jsonb, 'as they were then');
select is(live_clip_comments('01000000841', (select id from c)) -> 0 ->> 'body', 'السعر كام', 'and what was written');

-- A broadcast is looked at.
create temp table k as select live_look_ticket('01000000841', (select id from s)) as id;
select is(live_look_ticket('01000000841', (select id from s)), null, 'not twice in a moment');
select throws_ok($$select live_looked((select id from k), true)$$, 'P0001', null, 'a ticket has to be claimed first');
select claim_live_ticket((select id from k));
select is(live_looked((select id from k), true), 'warn', 'once: a warning');
update k set id = live_look_ticket('01000000841', (select id from s)); select claim_live_ticket((select id from k));
select is(live_looked((select id from k), true), 'stop', 'twice: over');
select is((select status || ended_by from live_streams where id = (select id from s)), 'endedadmin', 'and it says so');

select * from finish();
rollback;

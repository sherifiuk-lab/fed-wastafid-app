-- «خواطر»: who sees what, limits, reactions, comments and reports. Run with: supabase test db
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(15);

create function pg_temp.hdr(p_token text) returns void language sql as $$
  select set_config('request.headers',
                    json_build_object('x-fw-token', coalesce(p_token, ''), 'cf-connecting-ip', '9.9.9.9')::text, true);
$$;
create temp table tok (who text primary key, token text);
create function pg_temp.keep(p_who text, p_payload jsonb) returns void language sql as $$
  insert into tok values (p_who, p_payload ->> 'token') on conflict (who) do update set token = excluded.token;
$$;
create function pg_temp.t(p_who text) returns text language sql as $$ select token from tok where who = p_who $$;
create function pg_temp.id(p_phone text) returns uuid language sql as $$ select id from members where phone = p_phone $$;
create function pg_temp.post(p_body text) returns uuid language sql as $$ select id from posts where body = p_body $$;

select pg_temp.hdr(null);
select pg_temp.keep('a', register_account('أحمد علي', '01000000001', null, '1111', null));
select pg_temp.keep('b', register_account('بسمة زكي', '01000000002', null, '2222', null));
select pg_temp.keep('c', register_account('كريم سامي', '01000000003', null, '3333', null));

select pg_temp.hdr(pg_temp.t('a'));
select post_create('01000000001', 'للكل', 'public', 'g2', 'calm');
select post_create('01000000001', 'للمتابعين', 'followers');
select post_create('01000000001', 'ليّا بس', 'private');
select is(post_create('01000000001', repeat('x', 200), 'public', 'g1') ->> 'bg', null, 'long posts get no colour card');
select post_create('01000000001', 'خامسة', 'public');
select lives_ok($$select post_create('01000000001', 'سادسة', 'public')$$, 'no limit on posts in a day');
delete from posts where body = 'سادسة';

select pg_temp.hdr(pg_temp.t('b'));
select is((select count(*)::int from jsonb_array_elements(posts_feed('01000000002') -> 'items') x
            where x ->> 'body' in ('للكل', 'للمتابعين', 'ليّا بس')), 1, '«الكل» shows public posts only');
select throws_like($$select post_detail('01000000002', pg_temp.post('للمتابعين'))$$, '%مش متاحة%',
  'followers-only posts need a follow');
select follow_member('01000000002', pg_temp.id('01000000001'));
select is(post_detail('01000000002', pg_temp.post('للمتابعين')) ->> 'body', 'للمتابعين', 'and then they show');
select throws_like($$select post_detail('01000000002', pg_temp.post('ليّا بس'))$$, '%مش متاحة%',
  'private posts are mine only');

select post_react('01000000002', pg_temp.post('للكل'), 'like');
select is(post_react('01000000002', pg_temp.post('للكل'), 'love') ->> 'loves', '1', 'the reaction counts');
select is(post_mark_read('01000000002', pg_temp.post('للكل')) ->> 'reads', '1', '«قرأت» is counted');
select post_comment('01000000002', pg_temp.post('للكل'), 'ربنا يديمها 🌸');

select pg_temp.hdr(pg_temp.t('c'));
select post_react('01000000003', pg_temp.post('للكل'), 'like');
select is((select count(*)::int from user_notifications where phone = '01000000001' and data ? 'reactions'), 1,
  'reactions fold into one notice per post');
select throws_like($$select post_people('01000000003', pg_temp.post('للكل'), 'reads')$$, '%صاحب الخاطرة%',
  'only the author sees who read');
select is(post_comment('01000000003', pg_temp.post('للكل'), 'رد',
            (select id from post_comments where body = 'ربنا يديمها 🌸')) -> 'thread' -> 1 ->> 'body', 'رد',
  'replies go under the comment');
select is((select count(*)::int from user_notifications where phone = '01000000002' and data ? 'comment'), 1,
  'and tell the one who wrote it');

-- Blocking hides the author's posts both ways.
select pg_temp.hdr(pg_temp.t('a'));
select block_member('01000000001', pg_temp.id('01000000003'));
select pg_temp.hdr(pg_temp.t('c'));
select throws_like($$select post_detail('01000000003', pg_temp.post('للكل'))$$, '%مش متاحة%',
  'a blocked member does not see the post');

-- Five reports hide a post until an admin looks.
insert into post_reports (post_id, reporter) select pg_temp.post('خامسة'), '0100000009' || g from generate_series(1, 4) g;
select pg_temp.hdr(pg_temp.t('b'));
select post_report('01000000002', pg_temp.post('خامسة'), null, 'مسيء');
select ok((select hidden_at is not null from posts where body = 'خامسة'), '5 reports hide a post');

select pg_temp.hdr(pg_temp.t('a'));
select post_delete('01000000001', pg_temp.post('للكل'));
select is((select count(*)::int from user_notifications where data ->> 'post' is not null), 0,
  'deleting a post removes its notices');

select * from finish();
rollback;

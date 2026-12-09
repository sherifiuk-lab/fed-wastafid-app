-- «خواطر» reactions: six kinds, one per member; comment reactions and edits. Run with: supabase test db
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(8);

create function pg_temp.hdr(p_token text) returns void language sql as $$
  select set_config('request.headers',
                    json_build_object('x-fw-token', coalesce(p_token, ''), 'cf-connecting-ip', '9.9.9.9')::text, true);
$$;
create temp table tok (who text primary key, token text);
create function pg_temp.keep(p_who text, p_payload jsonb) returns void language sql as $$
  insert into tok values (p_who, p_payload ->> 'token') on conflict (who) do update set token = excluded.token;
$$;
create function pg_temp.t(p_who text) returns text language sql as $$ select token from tok where who = p_who $$;
create function pg_temp.post(p_body text) returns uuid language sql as $$ select id from posts where body = p_body $$;

select pg_temp.hdr(null);
select pg_temp.keep('a', register_account('أحمد علي', '01000000001', null, '1111', null));
select pg_temp.keep('b', register_account('بسمة زكي', '01000000002', null, '2222', null));

select pg_temp.hdr(pg_temp.t('a'));
select post_create('01000000001', 'للكل', 'public');

select pg_temp.hdr(pg_temp.t('b'));
select post_react('01000000002', pg_temp.post('للكل'), 'like');
select is(post_react('01000000002', pg_temp.post('للكل'), 'haha') ->> 'my_reaction', 'haha',
  'a new reaction replaces the old one');
select is((select count(*)::int from post_reactions where phone = '01000000002'), 1, 'one reaction per member');
select is(post_detail('01000000002', pg_temp.post('للكل')) -> 'reaction_counts', '{"haha": 1}'::jsonb,
  'counts per kind');
select is((select title from user_notifications where phone = '01000000001' and data ? 'reactions'),
  'إعجاب من بسمة زكي 👍', 'changing the reaction does not notify again');
select throws_like($$select post_react('01000000002', pg_temp.post('للكل'), 'angry')$$, '%مش معروف%',
  'only the six kinds');

select post_comment('01000000002', pg_temp.post('للكل'), 'ربنا يديمها');
select is(comment_react('01000000002', (select id from post_comments where body = 'ربنا يديمها'), 'love')
          ->> 'my_reaction', 'love', 'comments take the six reactions too');
select is(comment_update('01000000002', (select id from post_comments where body = 'ربنا يديمها'), 'ربنا يديمها عليك')
          -> 'thread' -> 0 ->> 'edited', 'true', 'and can be edited by their author');
select pg_temp.hdr(pg_temp.t('a'));
select throws_like($$select comment_update('01000000001', (select id from post_comments limit 1), 'تعديل')$$,
  '%مش موجود%', 'but not by someone else');

select * from finish();
rollback;

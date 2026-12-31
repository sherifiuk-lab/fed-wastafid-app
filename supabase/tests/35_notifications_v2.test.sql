-- Notifications v2: categories, muted kinds and quiet hours. Run with: supabase test db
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
create function pg_temp.id(p_phone text) returns uuid language sql as $$ select id from members where phone = p_phone $$;

select pg_temp.hdr(null);
select pg_temp.keep('a', register_account('أحمد علي', '01000000001', null, '1111', null));
select pg_temp.keep('b', register_account('بسمة زكي', '01000000002', null, '2222', null));
select pg_temp.keep('c', register_account('كريم سامي', '01000000003', null, '3333', null));

-- «أحمد» mutes posts: a comment is still under the bell, not on the phone.
select pg_temp.hdr(pg_temp.t('a'));
select set_notification_prefs('01000000001', array['posts', 'nonsense'], false, 1380, 480);
select is(my_notification_prefs('01000000001') -> 'muted', '["posts"]'::jsonb, 'unknown kinds are dropped');
select pg_temp.hdr(pg_temp.t('b'));
select follow_member('01000000002', pg_temp.id('01000000001'));
select _notify('01000000001', 'system', 'تعليق', '', '{"post": "x", "comment": "y"}'::jsonb, true);
select is((select push from user_notifications where phone = '01000000001' and data ? 'comment'), false,
  'a muted kind is not pushed');

select pg_temp.hdr(pg_temp.t('a'));
create temp table fol as
  select x from jsonb_array_elements(my_notifications('01000000001') -> 'items') x where x -> 'data' ? 'follow';
select is((select x ->> 'category' from fol), 'follows', 'each item has its category');
select is((select x -> 'actor' ->> 'name' from fol), 'بسمة زكي',
  'and a follow notice carries the follower''s card');
select is((select x -> 'actor' ->> 'follows_me' from fol), 'true', 'with the follow state');

-- «كريم» is in quiet hours right now: the push waits until they end.
select pg_temp.hdr(pg_temp.t('c'));
select set_notification_prefs('01000000003', '{}', true,
  ((extract(hour from now() at time zone 'Africa/Cairo') * 60 + extract(minute from now() at time zone 'Africa/Cairo'))::int + 1430) % 1440,
  ((extract(hour from now() at time zone 'Africa/Cairo') * 60 + extract(minute from now() at time zone 'Africa/Cairo'))::int + 60) % 1440);
select _notify('01000000003', 'system', 'تعليق', '', '{"post": "x", "comment": "y"}'::jsonb, true);
select ok((select push and push_at > now() + interval '50 minutes' from user_notifications
            where phone = '01000000003' and data ? 'comment'), 'quiet hours hold the push until they end');

select is(_notif_category('draw_win', '{}'), 'system', 'a win always reaches the phone');
select pg_temp.hdr(pg_temp.t('c'));
select throws_like($$select set_notification_prefs('01000000003', '{}', true, 2000, 480)$$, '%الوقت%',
  'times are checked');

select * from finish();
rollback;

-- Faces strip above the ads (home_faces): online members first, then «خواطر» (the admin's
-- first), always both. Only what the viewer may see. Run with: supabase test db
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(11);

create function pg_temp.hdr(p_token text) returns void language sql as $$
  select set_config('request.headers',
                    json_build_object('x-fw-token', coalesce(p_token, ''), 'cf-connecting-ip', '9.9.9.9')::text, true);
$$;
create temp table tok (who text primary key, token text);
create function pg_temp.keep(p_who text, p_payload jsonb) returns void language sql as $$
  insert into tok values (p_who, p_payload ->> 'token') on conflict (who) do update set token = excluded.token;
$$;
create function pg_temp.t(p_who text) returns text language sql as $$ select token from tok where who = p_who $$;
create function pg_temp.id(p_phone text) returns text language sql as $$ select id::text from members where phone = p_phone $$;
create function pg_temp.kinds(p_faces jsonb) returns text language sql as $$
  select string_agg(f ->> 'kind', ',' order by o) from jsonb_array_elements(p_faces) with ordinality as x(f, o)
$$;

select pg_temp.hdr(null);
select pg_temp.keep('me', register_account('منى', '01000000001', null, '1111', null));
select pg_temp.keep('adm', register_account('الإدارة', '01000000002', null, '2222', null));
select pg_temp.keep('w', register_account('كريم', '01000000003', null, '3333', null));
select pg_temp.keep('c', register_account('هبة', '01000000004', null, '4444', null));
select pg_temp.keep('r', register_account('يوسف', '01000000005', null, '5555', null));
select pg_temp.keep('x', register_account('سامي', '01000000006', null, '6666', null));
insert into settings (key, value) values ('admin_phone', '"01000000002"')
  on conflict (key) do update set value = excluded.value;

-- Not for someone else's phone.
select pg_temp.hdr(pg_temp.t('me'));
select throws_ok($$select home_faces('01000000003')$$, '28000', null, 'only my own faces');
select is(home_faces(null), '[]'::jsonb, 'nothing without an account');

-- Nobody online, no خواطر: empty.
select is(home_faces('01000000001'), '[]'::jsonb, 'nothing to show');

-- كريم writes, then the admin; هبة comments, يوسف reacts.
insert into posts (author, body) values ('01000000003', 'خاطرة كريم');
insert into posts (author, body) values ('01000000002', 'خاطرة الإدارة');
insert into post_comments (post_id, author, body)
  select id, '01000000004', 'حلوة' from posts where author = '01000000003';
insert into post_reactions (post_id, phone, kind)
  select id, '01000000005', 'like' from posts where author = '01000000003';

select is(pg_temp.kinds(home_faces('01000000001')), 'admin,author,comment,react',
  'admin first, then authors, commenters, reactors');
select is((home_faces('01000000001') -> 0 ->> 'post'),
  (select id::text from posts where author = '01000000002'), 'a خاطرة item opens that post');

-- An online author shows once, with their خاطرة and the online flag.
insert into activity_days (phone, day, app_seconds, last_ping_at) values
  ('01000000003', _cairo_today(), 600, now() - interval '1 minute');
select is(pg_temp.kinds(home_faces('01000000001')), 'admin,author,comment,react',
  'an online author keeps their خاطرة, no one twice');
select is((home_faces('01000000001') -> 1 ->> 'online')::boolean, true, 'and has the green dot');

-- Three online: only them (and never me).
insert into activity_days (phone, day, app_seconds, last_ping_at) values
  ('01000000001', _cairo_today(), 600, now()),
  ('01000000004', _cairo_today(), 600, now() - interval '1 minute'),
  ('01000000006', _cairo_today(), 600, now() - interval '2 minutes');
select is(pg_temp.kinds(home_faces('01000000001')), 'online,online,admin,author,react',
  'three online: خواطر still show next to them');
select ok(not (home_faces('01000000001') @> jsonb_build_array(jsonb_build_object('id', pg_temp.id('01000000001')))),
  'never myself');

-- A blocked member never shows, online or not.
insert into member_blocks (blocker, blocked) values ('01000000001', '01000000006');
select ok(not (home_faces('01000000001') @> jsonb_build_array(jsonb_build_object('id', pg_temp.id('01000000006')))),
  'blocked members are left out');
-- …and a hidden خاطرة is gone with its people.
delete from activity_days where phone <> '01000000001';
update posts set hidden_at = now() where author = '01000000003';
select is(pg_temp.kinds(home_faces('01000000001')), 'admin', 'hidden خواطر are left out');

select * from finish();
rollback;

-- Another member's followers / following lists. Run with: supabase test db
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
select pg_temp.keep('c', register_account('كريم سامي', '01000000003', null, '3333', null));

-- 60 members follow «أحمد»; «أحمد» follows 3 of them.
insert into members (name, phone, pin_hash)
select 'عضو ' || g, '01090000' || lpad(g::text, 3, '0'), 'x' from generate_series(1, 60) g;
insert into member_follows (follower, followee)
select '01090000' || lpad(g::text, 3, '0'), '01000000001' from generate_series(1, 60) g;
insert into member_follows (follower, followee)
select '01000000001', '01090000' || lpad(g::text, 3, '0') from generate_series(1, 3) g;
-- «كريم» already follows member 60: he goes to the end.
-- Member 1 follows «كريم» and he hasn't followed back: member 1 shows first.
insert into member_follows (follower, followee) values ('01000000003', '01090000060');
insert into member_follows (follower, followee) values ('01090000001', '01000000003');

select pg_temp.hdr(pg_temp.t('c'));
select is(jsonb_array_length(member_follow_list('01000000003', pg_temp.id('01000000001'), 'followers') -> 'items'),
  50, 'a page holds 50');
select is(member_follow_list('01000000003', pg_temp.id('01000000001'), 'followers') ->> 'more', 'true',
  'and says there is more');
select is(jsonb_array_length(member_follow_list('01000000003', pg_temp.id('01000000001'), 'followers', 50) -> 'items'),
  10, 'the next page has the rest');
select is(member_follow_list('01000000003', pg_temp.id('01000000001'), 'followers') -> 'items' -> 0 ->> 'name',
  'عضو 1', 'people who follow me and I did not follow back come first');
select is(member_follow_list('01000000003', pg_temp.id('01000000001'), 'followers', 50) -> 'items' -> 9 ->> 'name',
  'عضو 60', 'people I already follow go last');
select is(jsonb_array_length(member_follow_list('01000000003', pg_temp.id('01000000001'), 'following') -> 'items'),
  3, 'who he follows');
select ok(not (member_follow_list('01000000003', pg_temp.id('01000000001'), 'following') -> 'items' -> 0 ? 'phone'),
  'no phone numbers');

-- A blocked member is hidden from the list.
insert into member_blocks (blocker, blocked) values ('01090000001', '01000000003');
select is(jsonb_array_length(member_follow_list('01000000003', pg_temp.id('01000000001'), 'following') -> 'items'),
  2, 'blocks hide people from the list');

select * from finish();
rollback;

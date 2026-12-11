-- Sharper profile photos: a small thumbnail for lists, a big copy only via member_photo().
-- Run with: supabase test db
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(7);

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
select pg_temp.keep('a', register_account('أحمد', '01000000001', null, '1111', null));
select pg_temp.hdr(pg_temp.t('a'));

select is(member_photo(pg_temp.id('01000000001')), '', 'no photo yet');

select set_my_avatar_v2('01000000001', 'data:image/jpeg;base64,small', 'data:image/jpeg;base64,big');
select is(member_photo(pg_temp.id('01000000001')), 'data:image/jpeg;base64,big', 'the big copy is served');
select is((select avatar from members where phone = '01000000001'), 'data:image/jpeg;base64,small',
  'lists keep the small thumbnail');

select throws_like($$select set_my_avatar_v2('01000000001', 'data:image/jpeg;base64,x', 'data:image/jpeg;base64,' || repeat('a', 200001))$$,
  '%كبيرة%', 'a too big copy is refused');
select throws_like($$select set_my_avatar_v2('01000000001', '', 'data:image/jpeg;base64,big')$$,
  '%كبيرة%', 'no big copy without a thumbnail');

-- An old client saves only the thumbnail: the stale big copy goes, the thumbnail is served.
select set_my_avatar('01000000001', 'data:image/jpeg;base64,old');
select is(member_photo(pg_temp.id('01000000001')), 'data:image/jpeg;base64,old', 'old clients fall back to the thumbnail');

select set_my_avatar_v2('01000000001', '', '');
select is(member_photo(pg_temp.id('01000000001')), '', 'removing the photo removes both');

select * from finish();
rollback;

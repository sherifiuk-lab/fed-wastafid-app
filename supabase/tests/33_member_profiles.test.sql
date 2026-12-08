-- A member's profile page and their «شجرة». Run with: supabase test db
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
select pg_temp.keep('a', register_account('أحمد علي حسن', '01000000001', null, '1111', null));
select pg_temp.keep('b', register_account('بسمة زكي', '01000000002', null, '2222', null));
select pg_temp.keep('c', register_account('كريم سامي', '01000000003', null, '3333', null));
-- «كريم» is in «بسمة»'s tree, and so is a number that never registered.
update members set invited_by = 'بسمة زكي (01000000002)' where phone = '01000000003';
insert into members (name, phone, invited_by) values ('رقم بس', '01000000009', 'بسمة زكي (01000000002)');

select pg_temp.hdr(pg_temp.t('a'));
select is(member_profile('01000000001', pg_temp.id('01000000002')) ->> 'name', 'بسمة زكي',
  'any member can open another member''s page without following');
select is(jsonb_array_length(member_profile('01000000001', pg_temp.id('01000000002')) -> 'tree'), 1,
  'their tree lists registered members only');
select is(member_profile('01000000001', pg_temp.id('01000000002')) -> 'tree' -> 0 ->> 'name', 'كريم سامي',
  'by name');
select ok(not (member_profile('01000000001', pg_temp.id('01000000002')) ? 'phone')
          and not (member_profile('01000000001', pg_temp.id('01000000002')) -> 'tree' -> 0 ? 'phone'),
  'with no phone numbers');

select follow_member('01000000001', pg_temp.id('01000000003'));
select is(member_profile('01000000001', pg_temp.id('01000000002')) -> 'tree' -> 0 ->> 'following', 'true',
  'and my follow state for each');
select is(member_profile('01000000001', pg_temp.id('01000000003')) ->> 'followers_count', '1', 'with the counts');

select is((select data ->> 'route' from user_notifications where phone = '01000000003' and data ? 'follow'),
  '/u/' || pg_temp.id('01000000001')::text, '«متابع جديد» opens the follower''s page');

select pg_temp.hdr(pg_temp.t('b'));
select block_member('01000000002', pg_temp.id('01000000001'));
select pg_temp.hdr(pg_temp.t('a'));
select throws_like($$select member_profile('01000000001', pg_temp.id('01000000002'))$$, '%مش متاح%',
  'a member who blocked me is not shown');

select * from finish();
rollback;

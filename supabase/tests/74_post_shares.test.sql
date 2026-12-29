-- How many members shared a «خاطرة» (20270225000000_post_shares.sql).
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(7);

create function pg_temp.hdr(p_token text) returns void language sql as $$
  select set_config('request.headers',
                    json_build_object('x-fw-token', coalesce(p_token, ''), 'cf-connecting-ip', '9.9.9.7')::text, true);
$$;
create temp table tok (who text primary key, token text);
select pg_temp.hdr(null);
insert into tok select 'a', register_account('منى', '01000000741', null, '1111', null) ->> 'token';
insert into tok select 'b', register_account('كريم', '01000000742', null, '2222', null) ->> 'token';
insert into posts (id, author, body, visibility) values
  ('00000000-0000-0000-0000-000000000741', '01000000741', 'للكل', 'public'),
  ('00000000-0000-0000-0000-000000000742', '01000000741', 'لأصحابي', 'followers');

-- Counted even when sharing pays nothing.
update settings set value = '0'::jsonb where key = 'points_per_post_share';
select pg_temp.hdr((select token from tok where who = 'a'));
select is((post_detail('01000000741', '00000000-0000-0000-0000-000000000741') ->> 'shares')::int, 0, 'none yet');
select is((post_share_award('01000000741', '00000000-0000-0000-0000-000000000741') ->> 'shares')::int, 1, 'one share');
select is((post_share_award('01000000741', '00000000-0000-0000-0000-000000000741') ->> 'shares')::int, 1,
  'the same member again: still one');
select pg_temp.hdr((select token from tok where who = 'b'));
select is((post_share_award('01000000742', '00000000-0000-0000-0000-000000000741') ->> 'shares')::int, 2, 'another member');
select is((post_detail('01000000742', '00000000-0000-0000-0000-000000000741') ->> 'shares')::int, 2, 'the post shows it');
select post_share_award('01000000742', '00000000-0000-0000-0000-000000000742');
select is((select count(*)::int from post_shares where post_id = '00000000-0000-0000-0000-000000000742'), 0,
  'a post that is not public is not counted');
delete from posts where id = '00000000-0000-0000-0000-000000000741';
select is((select count(*)::int from post_shares), 0, 'gone with the post');

select * from finish();
rollback;

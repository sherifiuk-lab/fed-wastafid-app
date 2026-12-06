-- One device, one entry per prize; participants newest first. Run with: supabase test db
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
create function pg_temp.reward(p_title text) returns uuid language sql as $$ select id from rewards where title = p_title $$;

select pg_temp.hdr(null);
select pg_temp.keep('a', register_account('أحمد', '01000000001', null, '1111', null));
select pg_temp.keep('b', register_account('بسمة', '01000000002', null, '2222', null));
select pg_temp.keep('c', register_account('كريم', '01000000003', null, '3333', null));
update members set points = 20 where phone like '0100000000%';

insert into rewards (title, points, sort_order, min_participants, winners_count, deduct_points)
values ('جايزة الجهاز', 5, 1, 5, 1, true);

select pg_temp.hdr(pg_temp.t('a'));
select is(draw_join_v2('01000000001', pg_temp.reward('جايزة الجهاز'), 'device-aaaaaaaa') ->> 'ok', 'true',
  'first entry from a device works');

select pg_temp.hdr(pg_temp.t('b'));
select throws_like($$select draw_join_v2('01000000002', pg_temp.reward('جايزة الجهاز'), 'device-aaaaaaaa')$$,
  '%نفس الجهاز مرتين في نفس الجايزة%', 'same device, other number: refused');
select is((select points from members where phone = '01000000002'), 20, 'the refused entry cost no points');
select is((select count(*)::int from draw_entries), 1, 'and left no entry behind');
select is(draw_join_v2('01000000002', pg_temp.reward('جايزة الجهاز'), 'device-bbbbbbbb') ->> 'ok', 'true',
  'a new device takes part as usual');

select pg_temp.hdr(pg_temp.t('c'));
select draw_join_v2('01000000003', pg_temp.reward('جايزة الجهاز'), 'device-cccccccc');
update draw_entries set joined_at = now() - interval '2 hours' where phone = '01000000001';
update draw_entries set joined_at = now() - interval '1 hour' where phone = '01000000002';
select is((draw_participants('01000000003',
             (select id from draw_rounds where reward_title = 'جايزة الجهاز' limit 1)) -> 'items' -> 0 ->> 'name'),
  'كريم', 'the newest joiner is listed first');
select is((draw_participants('01000000003',
             (select id from draw_rounds where reward_title = 'جايزة الجهاز' limit 1)) -> 'items' -> 2 ->> 'name'),
  'أحمد', 'the oldest joiner is listed last');

select * from finish();
rollback;

-- One daily cap: new numbers are always added, but their points stop at daily_points_cap.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(9);

create function pg_temp.hdr(p_token text, p_ip text default '9.9.9.9') returns void language sql as $$
  select set_config('request.headers',
                    json_build_object('x-fw-token', coalesce(p_token, ''), 'cf-connecting-ip', p_ip)::text, true);
$$;
create temp table tok (who text primary key, token text);
create function pg_temp.keep(p_who text, p_payload jsonb) returns void language sql as $$
  insert into tok values (p_who, p_payload ->> 'token') on conflict (who) do update set token = excluded.token;
$$;
create function pg_temp.t(p_who text) returns text language sql as $$ select token from tok where who = p_who $$;
create function pg_temp.numbers(p_from int, p_count int) returns jsonb language sql as $$
  select jsonb_agg(jsonb_build_object('name', 'جهة ' || g, 'phone', '0155' || lpad(g::text, 7, '0')))
    from generate_series(p_from, p_from + p_count - 1) g
$$;

select pg_temp.hdr(null);
select pg_temp.keep('big', register_account('كتير', '01000000701', null, '1111', null));
update members set points = 0 where phone = '01000000701';
update settings set value = '30' where key = 'daily_points_cap';

select pg_temp.hdr(pg_temp.t('big'));
select is(add_members('01000000701', pg_temp.numbers(1, 100)) - 'known',
  '{"added": 100, "earned": 30, "points": 30, "capped": true}'::jsonb,
  '100 new numbers: all added, only 30 points (the cap)');
select is((select count(*)::int from members where invited_by = 'كتير (01000000701)'), 100,
  'every number was still added');
select is(add_members('01000000701', pg_temp.numbers(101, 50)) ->> 'earned', '0',
  'more numbers the same day: added, no points');
select is((select points from members where phone = '01000000701'), 30, 'balance stays at the cap');
select is((select awarded from contact_awards where sender_phone = '01000000701'), 30,
  'the day''s ledger holds what was really paid');

-- Shares count toward the same cap.
insert into rewards (title, points) values ('جايزة', 5);
select is(share_item('01000000701', 'reward', (select id from rewards where title = 'جايزة')) ->> 'awarded', '0',
  'a share at the cap earns nothing');

-- A different member still earns, within the cap.
select pg_temp.hdr(null);
select pg_temp.keep('small', register_account('قليل', '01000000702', null, '1111', null));
update members set points = 0 where phone = '01000000702';
select pg_temp.hdr(pg_temp.t('small'));
select is(add_members('01000000702', pg_temp.numbers(201, 4)) ->> 'earned', '4', 'under the cap: full points');
select is(_points_today('01000000702'), 4, '_points_today counts contacts');
select is(add_members('01000000702', pg_temp.numbers(201, 4)) ->> 'capped', 'false', 'nothing capped when nothing is new');

select * from finish();
rollback;

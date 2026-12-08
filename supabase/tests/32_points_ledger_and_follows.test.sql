-- «نقاطي» (points ledger) and member follows. Run with: supabase test db
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(9);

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

-- Ledger ---------------------------------------------------------------------------
select pg_temp.hdr(pg_temp.t('a'));
select set_my_birthday('01000000001', 14, 11);
select is((select reason from points_ledger where phone = '01000000001' order by id desc limit 1), 'birthday',
  'the reason comes from the RPC that changed the balance');
select is((select delta from points_ledger where phone = '01000000001' order by id desc limit 1), 5,
  'with the change and');
select is((select balance from points_ledger where phone = '01000000001' order by id desc limit 1),
  (select points from members where phone = '01000000001'), 'the balance after it');
select is(my_points_ledger('01000000001') -> 'items' -> 0 ->> 'reason', 'birthday', 'the member sees it, newest first');

insert into members (name, phone) values ('رقم في شجرة', '01000000009');
update members set points = points + 3 where phone = '01000000009';
select is((select count(*)::int from points_ledger where phone = '01000000009'), 0,
  'numbers that never registered are not logged');

-- Follows --------------------------------------------------------------------------
select pg_temp.hdr(pg_temp.t('b'));
select follow_member('01000000002', pg_temp.id('01000000001'));
select follow_member('01000000002', pg_temp.id('01000000001'), false);
select follow_member('01000000002', pg_temp.id('01000000001'));
select is((select count(*)::int from user_notifications where phone = '01000000001' and data ? 'follow'), 1,
  '«متابع جديد» once per pair, even after unfollow and follow again');

select pg_temp.hdr(pg_temp.t('a'));
select follow_member('01000000001', pg_temp.id('01000000002'));
select is(my_follows('01000000001') ->> 'friends_count', '1', 'following each other makes friends');

select block_member('01000000001', pg_temp.id('01000000002'));
select is(my_follows('01000000001') ->> 'followers_count', '0', 'blocking removes the follow');
select pg_temp.hdr(pg_temp.t('b'));
select throws_like($$select follow_member('01000000002', pg_temp.id('01000000001'))$$, '%مش متاح%',
  'a blocked member cannot follow again');

select * from finish();
rollback;

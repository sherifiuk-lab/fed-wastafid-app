-- The first withdrawal: full name + «أقر إن المحفظة باسمي» instead of the national ID.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(8);

create function pg_temp.hdr(p_token text) returns void language sql as $$
  select set_config('request.headers',
                    json_build_object('x-fw-token', coalesce(p_token, ''), 'cf-connecting-ip', '9.9.9.8')::text, true);
$$;
create temp table tok (who text primary key, token text);
create function pg_temp.keep(p_who text, p_payload jsonb) returns void language sql as $$
  insert into tok values (p_who, p_payload ->> 'token') on conflict (who) do update set token = excluded.token;
$$;
create function pg_temp.t(p_who text) returns text language sql as $$ select token from tok where who = p_who $$;

select pg_temp.hdr(null);
select pg_temp.keep('b', register_account('منى علي', '01000000002', null, '1111', null));

select set_config('fw.points_reason', 'share', true);
update members set points = points + 200 where phone = '01000000002';
select set_config('fw.points_reason', '', true);
insert into activity_days (phone, day, app_seconds) values ('01000000002', _cairo_today(), 3600);
insert into settings (key, value) values
  ('monetize_block_points', '100'), ('monetize_block_piasters', '1000'), ('monetize_min_points', '100'),
  ('monetize_min_hours', '1'), ('monetize_min_followers', '0'), ('monetize_enabled', '1')
on conflict (key) do update set value = excluded.value;

select pg_temp.hdr(pg_temp.t('b'));
select wallet_convert('01000000002');
update wallet_tx set available_at = now() - interval '1 day' where phone = '01000000002';

select throws_like($$select wallet_withdraw('01000000002', 'vodafone', '01012345670', 'منى علي محمد حسن', null)$$,
  '%الإقرار%', 'no national ID and no confirmation: refused');
select throws_like($$select wallet_withdraw('01000000002', 'vodafone', '01012345670', 'منى', null, true)$$,
  '%الرباعي%', 'the full name is still needed');
select is((wallet_withdraw('01000000002', 'vodafone', '01012345670', 'منى علي محمد حسن', null, true)
           ->> 'pending')::int, 2000, 'full name + confirmation: requested');
select ok((select national_id is null and confirmed_at is not null from wallet_profiles
            where phone = '01000000002'), 'no national ID stored, the confirmation is');
select is(my_wallet('01000000002') -> 'profile' ->> 'national_id', null, 'the wallet shows no ID');
select is(my_wallet('01000000002') -> 'profile' ->> 'full_name', 'منى علي محمد حسن', 'but shows the name');

-- A national ID sent by an old app is ignored once the member confirms.
delete from payout_requests where phone = '01000000002';
delete from wallet_profiles where phone = '01000000002';
select wallet_withdraw('01000000002', 'vodafone', '01012345670', 'منى علي محمد حسن', '29001011234567', true);
select is((select national_id from wallet_profiles where phone = '01000000002'), null,
  'with the confirmation no ID is kept');

-- Old apps: a valid national ID without the confirmation still works.
delete from payout_requests where phone = '01000000002';
delete from wallet_profiles where phone = '01000000002';
select is((wallet_withdraw('01000000002', 'vodafone', '01012345670', 'منى علي محمد حسن', '29001011234567')
           ->> 'pending')::int, 2000, 'an old app with the national ID still works');

select * from finish();
rollback;

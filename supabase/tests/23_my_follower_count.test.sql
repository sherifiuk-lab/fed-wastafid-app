-- my_follower_count: the owner gets a number of followers, nothing else.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(3);

create function pg_temp.hdr(p_token text, p_ip text default '9.9.9.9') returns void language sql as $$
  select set_config('request.headers',
                    json_build_object('x-fw-token', coalesce(p_token, ''), 'cf-connecting-ip', p_ip)::text, true);
$$;
create function pg_temp.admin(p_on boolean) returns void language sql as $$
  select set_config('request.jwt.claim.sub', case when p_on then '00000000-0000-0000-0000-0000000000ad' else '' end, true),
         set_config('request.jwt.claims',
                    case when p_on then '{"sub":"00000000-0000-0000-0000-0000000000ad","role":"authenticated"}' else '' end, true);
$$;
create temp table tok (who text primary key, token text);
create function pg_temp.keep(p_who text, p_payload jsonb) returns void language sql as $$
  insert into tok values (p_who, p_payload ->> 'token') on conflict (who) do update set token = excluded.token;
$$;
create function pg_temp.t(p_who text) returns text language sql as $$ select token from tok where who = p_who $$;

insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000ad', 'admin@test.local');
insert into admins (user_id) values ('00000000-0000-0000-0000-0000000000ad');
select pg_temp.hdr(null);
select pg_temp.keep('adv', register_account('معلن', '01000000601', null, '1111', null));
update members set can_advertise = true where phone = '01000000601';
select pg_temp.keep('fan', register_account('متابع', '01000000602', null, '1111', null));
select pg_temp.hdr(pg_temp.t('fan'));
select follow_advertiser('01000000602', (select id from members where phone = '01000000601'), true);
select pg_temp.hdr(pg_temp.t('adv'));
select is(my_follower_count('01000000601'), 1, 'the advertiser sees one follower');
select pg_temp.hdr(pg_temp.t('fan'));
select is(my_follower_count('01000000602'), 0, 'a member with no followers sees zero');
select pg_temp.hdr(null);
select throws_ok($$select my_follower_count('01000000601')$$, null, null, 'needs the owner''s token');
select * from finish();
rollback;

-- set_my_area: the owner stores a short optional area; others cannot.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(3);

create function pg_temp.hdr(p_token text, p_ip text default '9.9.9.9') returns void language sql as $$
  select set_config('request.headers',
                    json_build_object('x-fw-token', coalesce(p_token, ''), 'cf-connecting-ip', p_ip)::text, true);
$$;
create temp table tok (who text primary key, token text);
create function pg_temp.keep(p_who text, p_payload jsonb) returns void language sql as $$
  insert into tok values (p_who, p_payload ->> 'token') on conflict (who) do update set token = excluded.token;
$$;
create function pg_temp.t(p_who text) returns text language sql as $$ select token from tok where who = p_who $$;

select pg_temp.hdr(null);
select pg_temp.keep('a', register_account('منى', '01000000701', null, '1111', null));
select pg_temp.keep('b', register_account('كريم', '01000000702', null, '1111', null));

select pg_temp.hdr(pg_temp.t('a'));
select set_my_area('01000000701', '  أبو تيج  ');
select is((select area from members where phone = '01000000701'), 'أبو تيج', 'the area is trimmed and saved');

select throws_ok($$select set_my_area('01000000702', 'x')$$, null, null, 'cannot set another member''s area');

select set_my_area('01000000701', repeat('م', 200));
select is((select length(area) from members where phone = '01000000701'), 80, 'capped at 80 characters');

select * from finish();
rollback;

-- «✨ صورة بالذكاء الاصطناعي»: 3 a day (20270204000000_khawater_ai_images.sql). Run with: supabase test db
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(14);

create function pg_temp.hdr(p_token text) returns void language sql as $$
  select set_config('request.headers',
                    json_build_object('x-fw-token', coalesce(p_token, ''), 'cf-connecting-ip', '9.9.9.9')::text, true);
$$;
create temp table tok (who text primary key, token text);
create function pg_temp.keep(p_who text, p_payload jsonb) returns void language sql as $$
  insert into tok values (p_who, p_payload ->> 'token') on conflict (who) do update set token = excluded.token;
$$;
create function pg_temp.as_(p_who text) returns void language sql as $$
  select pg_temp.hdr((select token from tok where who = p_who));
$$;
create temp table t (n int primary key, id uuid);

select pg_temp.hdr(null);
select pg_temp.keep('a', register_account('رسّام أول', '01000000611', null, '1111', null));
select pg_temp.keep('b', register_account('رسّام تاني', '01000000612', null, '2222', null));

select throws_like($$ select ai_image_ticket('01000000611', 'create') $$, '%سجّل الدخول%',
  'a ticket needs the member signed in');

select pg_temp.as_('a');
select is(ai_image_quota('01000000611'), '{"left": 3, "limit": 3}'::jsonb, '3 a day to start');
insert into t select 1, (ai_image_ticket('01000000611', 'create') ->> 'ticket')::uuid;
select is((ai_image_quota('01000000611') ->> 'left')::int, 2, 'a ticket in flight counts');
select throws_like($$ select ai_image_ticket('01000000611', 'paint') $$, '%طلب غير صحيح%',
  'only create or edit');

-- The Cloudflare endpoint (anon, no member) uses the ticket up once.
select pg_temp.hdr(null);
select is(claim_ai_image((select id from t where n = 1)), 'create', 'the endpoint claims a fresh ticket');
select throws_like($$ select claim_ai_image((select id from t where n = 1)) $$, '%انتهى%',
  'a ticket works once');
select is(ai_image_done((select id from t where n = 1)), true, 'the endpoint counts the picture');

-- A failed picture gives the member their go back after 3 minutes.
select pg_temp.as_('a');
insert into t select 2, (ai_image_ticket('01000000611', 'edit') ->> 'ticket')::uuid;
update ai_image_tickets set created_at = now() - interval '4 minutes', claimed_at = now() - interval '4 minutes'
 where id = (select id from t where n = 2);
select is((ai_image_quota('01000000611') ->> 'left')::int, 2, 'a picture that failed does not count');
select throws_like($$ select claim_ai_image((select id from t where n = 2)) $$, '%انتهى%',
  'an old ticket cannot be used');

insert into t select 3, (ai_image_ticket('01000000611', 'create') ->> 'ticket')::uuid;
insert into t select 4, (ai_image_ticket('01000000611', 'edit') ->> 'ticket')::uuid;
select is((ai_image_quota('01000000611') ->> 'left')::int, 0, 'made and in-flight pictures add up');
select throws_like($$ select ai_image_ticket('01000000611', 'create') $$, '%3 في اليوم%',
  'no fourth picture today');

-- Another member has their own 3.
select pg_temp.as_('b');
select is((ai_image_ticket('01000000612', 'create') ->> 'left')::int, 2, 'each member has their own 3');

-- The whole app stops at the daily cap (inside Cloudflare''s free allowance).
update settings set value = '4'::jsonb where key = 'ai_images_daily_cap';
select throws_like($$ select ai_image_ticket('01000000612', 'create') $$, '%رصيد الصور%',
  'the app-wide cap for the day');

-- Members cannot read the tickets table.
select is(has_table_privilege('anon', 'public.ai_image_tickets', 'select'), false,
  'the tickets are not readable from the app');

select * from finish();
rollback;

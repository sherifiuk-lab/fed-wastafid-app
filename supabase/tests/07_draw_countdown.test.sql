-- Countdown length per reward (1 minute to 23:59, default 59). Run with: supabase test db
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(12);

create function pg_temp.hdr(p_token text) returns void language sql as $$
  select set_config('request.headers',
                    json_build_object('x-fw-token', coalesce(p_token, ''), 'cf-connecting-ip', '9.9.9.9')::text, true);
$$;
create temp table tok (who text primary key, token text);
create function pg_temp.keep(p_who text, p_payload jsonb) returns void language sql as $$
  insert into tok values (p_who, p_payload ->> 'token') on conflict (who) do update set token = excluded.token;
$$;
create function pg_temp.t(p_who text) returns text language sql as $$ select token from tok where who = p_who $$;
create function pg_temp.round(p_title text) returns draw_rounds language sql as $$
  select * from draw_rounds where reward_title = p_title and status <> 'cancelled' order by created_at desc limit 1 $$;
create function pg_temp.minutes_left(p_title text) returns int language sql as $$
  select round(extract(epoch from ((pg_temp.round(p_title)).draw_at - now())) / 60)::int $$;

select pg_temp.hdr(null);
select pg_temp.keep('a', register_account('أحمد', '01000000001', null, '1111', null));
select pg_temp.keep('b', register_account('بسمة', '01000000002', null, '2222', null));
update members set points = 50 where phone in ('01000000001', '01000000002');

select is(_countdown_text(59), '59 دقيقة', 'minutes only');
select is(_countdown_text(120), '2 ساعة', 'whole hours');
select is(_countdown_text(1439), '23 ساعة و 59 دقيقة', 'the maximum, 23:59');

select throws_ok($$insert into rewards (title, points, countdown_minutes) values ('x', 1, 1440)$$,
  '23514', null, 'no longer than 23:59');
select throws_ok($$insert into rewards (title, points, countdown_minutes) values ('x', 1, 0)$$,
  '23514', null, 'at least a minute');

insert into rewards (title, points, sort_order, min_participants, countdown_minutes, deduct_points)
values ('ساعتين ونص', 1, 1, 2, 150, false), ('افتراضي', 1, 2, 2, default, false);
select draws_overview();
select is((pg_temp.round('ساعتين ونص')).countdown_minutes, 150, 'a new round takes its reward''s countdown');
select is((x.item ->> 'countdown')::int, 150, 'and the overview shows it')
  from (select i as item from jsonb_array_elements(draws_overview() -> 'items') i
         where i ->> 'title' = 'ساعتين ونص') x;

select pg_temp.hdr(pg_temp.t('a'));
select draw_join('01000000001', (select id from rewards where title = 'ساعتين ونص'));
select pg_temp.hdr(pg_temp.t('b'));
select draw_join('01000000002', (select id from rewards where title = 'ساعتين ونص'));
select is(pg_temp.minutes_left('ساعتين ونص'), 150, 'a full draw counts down 2:30, not 59 minutes');
select ok((select body from admin_notifications where title = 'اكتمل العدد: ساعتين ونص')
            like 'السحب هيبدأ بعد 2 ساعة و 30 دقيقة%', 'the admin notice says the real length');
select ok((select body from user_notifications where kind = 'draw_countdown' limit 1)
            like '%السحب بعد 2 ساعة و 30 دقيقة%', 'and so does the members'' notice');

select pg_temp.hdr(pg_temp.t('a'));
select draw_join('01000000001', (select id from rewards where title = 'افتراضي'));
update rewards set countdown_minutes = 5 where title = 'افتراضي';
select is((pg_temp.round('افتراضي')).countdown_minutes, 5, 'editing the reward updates its open round');
select pg_temp.hdr(pg_temp.t('b'));
select draw_join('01000000002', (select id from rewards where title = 'افتراضي'));
select is(pg_temp.minutes_left('افتراضي'), 5, 'and the countdown uses the new length');

select * from finish();
rollback;

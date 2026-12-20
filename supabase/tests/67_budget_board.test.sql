-- «💰 الميزانية»: carry-over month to month, the logged budget, and the board (20270216000000_budget_board.sql).
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(23);

create function pg_temp.hdr(p_token text) returns void language sql as $$
  select set_config('request.headers',
                    json_build_object('x-fw-token', coalesce(p_token, ''), 'cf-connecting-ip', '9.9.9.9')::text, true);
$$;
create temp table tok (who text primary key, token text);
select pg_temp.hdr(null);
insert into tok select 'a', register_account('سارة علي محمود', '01000000671', null, '1111', null) ->> 'token';
insert into tok select 'b', register_account('كريم', '01000000672', null, '2222', null) ->> 'token';

-- Months as Cairo dates: this one, and the two before it.
create temp table mon as
select date_trunc('month', _cairo_today())::date as m0,
       (date_trunc('month', _cairo_today()) - interval '1 month')::date as m1,
       (date_trunc('month', _cairo_today()) - interval '2 month')::date as m2;
create function pg_temp.at(p_month date, p_day int) returns timestamptz language sql as $$
  select (p_month + (p_day - 1))::timestamp at time zone 'Africa/Cairo' $$;

-- Only this test's money counts.
delete from payout_requests;
delete from wallet_tx;
delete from monetize_budget_log;
-- 1 000 EGP two months ago, 2 000 from the middle of last month.
insert into monetize_budget_log (at, budget)
select pg_temp.at(m2, 1) - interval '1 day', 100000 from mon
union all select pg_temp.at(m1, 15), 200000 from mon;
insert into settings (key, value) select 'monetize_carry_from', to_jsonb(m2::text) from mon
on conflict (key) do update set value = excluded.value;

-- Changing the budget is logged (3 000 EGP from now on).
insert into settings (key, value) values ('monetize_month_budget', to_jsonb('300000'::text))
on conflict (key) do update set value = excluded.value;
select is((select budget from monetize_budget_log order by at desc, id desc limit 1), 300000::bigint,
          'a new month budget is logged');
select is((select count(*) from monetize_budget_log), 3::bigint, 'one entry per change');
update settings set value = value where key = 'monetize_month_budget';
select is((select count(*) from monetize_budget_log), 3::bigint, 'the same value again is not a change');

select is(_month_base((select m2 from mon)), 100000::bigint, 'two months ago: the budget then');
select is(_month_base((select m1 from mon)), 200000::bigint, 'last month: the budget at its end');
select is(_month_base((select m0 from mon)), 300000::bigint, 'this month: today''s budget');

-- Two months ago: b converts 600 EGP (leftover 400). Last month: a 100, b 1 300 of 2 000 + 400
-- (leftover 1 000).
insert into wallet_tx (phone, kind, points, amount, created_at)
select '01000000672', 'convert', 1, 60000, pg_temp.at(m2, 5) from mon
union all select '01000000671', 'convert', 1, 10000, pg_temp.at(m1, 3) from mon
union all select '01000000672', 'convert', 1, 130000, pg_temp.at(m1, 4) from mon;
select is(_month_carried_in((select m1 from mon)), 40000::bigint, 'last month got two months ago''s leftover');
select is(_month_carried_in((select m0 from mon)), 100000::bigint, 'this month gets last month''s, all of it');
select is(_month_carried_in((select m2 from mon)), 0::bigint, 'nothing before the first carry month');

-- This month: a converts 200 then 100, b 80. a was paid 150 and has 120 waiting for review.
insert into wallet_tx (phone, kind, points, amount, created_at) values
  ('01000000671', 'convert', 1, 20000, now() - interval '2 seconds'),
  ('01000000671', 'convert', 1, 10000, now() - interval '1 second'),
  ('01000000672', 'convert', 1, 8000, now() - interval '1 second');
insert into payout_requests (id, phone, amount, method, account, full_name, status, created_at, decided_at)
values ('00000000-0000-0000-0000-000000006701', '01000000671', 15000, 'vodafone', '01000000671', 'سارة علي محمود',
        'paid', now() - interval '1 hour', now() - interval '30 minutes'),
       ('00000000-0000-0000-0000-000000006702', '01000000671', 12000, 'instapay', 'sara@x', 'سارة علي محمود',
        'pending', now() - interval '10 minutes', null);
insert into wallet_tx (phone, kind, amount, payout_id, created_at)
values ('01000000671', 'withdraw', 15000, '00000000-0000-0000-0000-000000006701', now() - interval '30 minutes');

select pg_temp.hdr(null);
select throws_ok($$ select budget_board('01000000671') $$, '28000', null, 'signed in members only');
select throws_ok($$ select budget_board(null) $$, '28000', null, 'not without a number either');

select pg_temp.hdr((select token from tok where who = 'b'));
create temp table board as select budget_board('01000000672') as j;
select is((select (j ->> 'budget')::bigint from board), 400000::bigint, 'budget = this month''s + carried over');
select is((select (j ->> 'carried_in')::bigint from board), 100000::bigint, 'carried over, shown apart');
select is((select (j ->> 'converted')::bigint from board), 38000::bigint, 'converted this month');
-- a: last month's 100 is paid first, then 50 of the 200; the next 120 wait for review.
select is((select (j ->> 'paid')::bigint from board), 5000::bigint, 'paid out (oldest money first)');
select is((select (j ->> 'pending')::bigint from board), 12000::bigint, 'waiting for review');
select is((select (j ->> 'wallet')::bigint from board), 21000::bigint, 'still in wallets');
select is((select (j ->> 'left')::bigint from board), 362000::bigint, 'left of the budget');
select is((select array[(j ->> 'paid_members')::int, (j ->> 'pending_members')::int, (j ->> 'wallet_members')::int]
             from board), array[1, 1, 2], 'how many members in each');
select is((select (j ->> 'today_left')::bigint from board),
          (select greatest(0, floor(400000 * extract(day from _cairo_today())
                                     / extract(day from (m0 + interval '1 month - 1 day'))::numeric)::bigint - 38000)
             from mon),
          'today: opened day by day, unused days roll on');
select is((select j -> 'recent' -> 0 ->> 'name' from board), 'سارة ع.', 'short names: first name and an initial');
select is((select jsonb_array_length(j -> 'recent') from board), 2, 'paid and waiting, not rejected');
-- The room for converting uses the same budget.
select is((_monetize_room('01000000672') ->> 'month_left')::bigint, 362000::bigint,
          'converting is limited by the budget with its carry-over');

select * from finish();
rollback;

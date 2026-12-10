-- «تحقيق الربح»: points earned by activity → wallet → withdrawal approved by the admin.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(17);

create function pg_temp.hdr(p_token text) returns void language sql as $$
  select set_config('request.headers',
                    json_build_object('x-fw-token', coalesce(p_token, ''), 'cf-connecting-ip', '9.9.9.9')::text, true);
$$;
create temp table tok (who text primary key, token text);
create function pg_temp.keep(p_who text, p_payload jsonb) returns void language sql as $$
  insert into tok values (p_who, p_payload ->> 'token') on conflict (who) do update set token = excluded.token;
$$;
create function pg_temp.t(p_who text) returns text language sql as $$ select token from tok where who = p_who $$;
create function pg_temp.admin(p_on boolean) returns void language sql as $$
  select set_config('request.jwt.claims', case when p_on then
           json_build_object('sub', '00000000-0000-4000-8000-0000000000aa', 'role', 'authenticated')::text
         else '{}' end, true),
         set_config('request.jwt.claim.sub', case when p_on then '00000000-0000-4000-8000-0000000000aa' else '' end, true);
$$;
insert into auth.users (id, email) values ('00000000-0000-4000-8000-0000000000aa', 'boss@example.com')
on conflict do nothing;
insert into admins (user_id) values ('00000000-0000-4000-8000-0000000000aa') on conflict do nothing;

select pg_temp.hdr(null);
select pg_temp.keep('a', register_account('أحمد علي', '01000000001', null, '1111', null));

-- 250 points from sharing, 1000 from the admin (those do not convert), and 1 hour in the app.
select set_config('fw.points_reason', 'share', true);
update members set points = points + 250 where phone = '01000000001';
select set_config('fw.points_reason', 'admin', true);
update members set points = points + 1000 where phone = '01000000001';
select set_config('fw.points_reason', '', true);
insert into activity_days (phone, day, app_seconds) values ('01000000001', _cairo_today(), 3600);

-- Small rules for the test: 100 points = 10 ج, qualify at 100 points + 1 hour.
insert into settings (key, value) values
  ('monetize_block_points', '100'), ('monetize_block_piasters', '1000'), ('monetize_min_points', '100'),
  ('monetize_min_hours', '1'), ('monetize_min_followers', '0')
on conflict (key) do update set value = excluded.value;

select pg_temp.hdr(pg_temp.t('a'));
select is((my_wallet('01000000001') ->> 'points')::int, 250, 'only points earned by activity convert');
select ok((my_wallet('01000000001') ->> 'eligible')::boolean, 'points + hours + followers: eligible');
select throws_like($$select wallet_convert('01000000001')$$, '%متوقف%', 'off until the admin turns it on');

insert into settings (key, value) values ('monetize_enabled', '1')
on conflict (key) do update set value = excluded.value;
select is((wallet_convert('01000000001') ->> 'balance')::int, 2000, 'two whole blocks → 20 ج in the wallet');
select is((select delta from points_ledger where phone = '01000000001' order by id desc limit 1), -200,
  'the points left the balance');
select is((select reason from points_ledger where phone = '01000000001' order by id desc limit 1), 'cashout',
  'and the history says why');
select is((my_wallet('01000000001') ->> 'available')::int, 0, 'locked for 28 days');
select throws_like($$select wallet_withdraw('01000000001', 'vodafone', '01012345678', 'أحمد علي محمد', '29001011234567')$$,
  '%مفيش فلوس%', 'nothing to withdraw yet');

update wallet_tx set available_at = now() - interval '1 day' where phone = '01000000001';
select throws_like($$select wallet_withdraw('01000000001', 'vodafone', '01012345678', 'أحمد', '123')$$,
  '%الرباعي%', 'the first time needs the full name');
select throws_like($$select wallet_withdraw('01000000001', 'vodafone', '01012345678', 'أحمد علي محمد', '123')$$,
  '%14 رقم%', 'and the national ID');
select is((wallet_withdraw('01000000001', 'vodafone', '01012345678', 'أحمد علي محمد', '29001011234567')
           ->> 'pending')::int, 2000, 'everything available is requested');
select throws_like($$select wallet_withdraw('01000000001', 'vodafone', '01012345678', null, null)$$,
  '%بيتراجع%', 'one request at a time');

-- The admin rejects with a reason (the money comes back), then pays.
select pg_temp.admin(true);
select throws_like($$select admin_decide_payout((select id from payout_requests limit 1), false, '')$$,
  '%سبب%', 'a rejection needs a reason');
select admin_decide_payout((select id from payout_requests limit 1), false, 'الرقم غلط');
select pg_temp.admin(false);
select is((my_wallet('01000000001') ->> 'available')::int, 2000, 'a rejected request frees the money');
select wallet_withdraw('01000000001', 'instapay', 'ahmed@instapay', null, null);
select pg_temp.admin(true);
select admin_decide_payout((select id from payout_requests where status = 'pending'), true, null);
select pg_temp.admin(false);
select is((my_wallet('01000000001') ->> 'balance')::int, 0, 'paid: the wallet is empty');
select ok(exists (select 1 from user_notifications where phone = '01000000001' and data ? 'wallet'
                   and title like 'اتحوّلتلك%'), 'and the member is told');

select throws_like($$select admin_monetize()$$, '%صلاحية%', 'admins only');

select * from finish();
rollback;

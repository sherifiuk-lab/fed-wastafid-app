-- Draws (HANDOFF §3.5, §6.3): several winners, scheduled run, refunds on a new round,
-- prizes for winners only, public data without phone numbers. Run with: supabase test db
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(40);

create function pg_temp.hdr(p_token text) returns void language sql as $$
  select set_config('request.headers',
                    json_build_object('x-fw-token', coalesce(p_token, ''), 'cf-connecting-ip', '9.9.9.9')::text, true);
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
create function pg_temp.pts(p_phone text) returns int language sql as $$ select points from members where phone = p_phone $$;
create function pg_temp.reward(p_title text) returns uuid language sql as $$ select id from rewards where title = p_title $$;
create function pg_temp.item(p_overview jsonb, p_title text) returns jsonb language sql as $$
  select i from jsonb_array_elements(p_overview -> 'items') i where i ->> 'title' = p_title $$;
create function pg_temp.round(p_title text) returns draw_rounds language sql as $$
  select * from draw_rounds where reward_title = p_title and status <> 'cancelled' order by created_at desc limit 1 $$;

insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000ad', 'admin@test.local');
insert into admins (user_id) values ('00000000-0000-0000-0000-0000000000ad');

select pg_temp.hdr(null);
select pg_temp.keep('a', register_account('أحمد علي حسن', '01000000001', null, '1111', null));
select pg_temp.keep('b', register_account('بسمة', '01000000002', null, '2222', null));
select pg_temp.keep('c', register_account('كريم', '01000000003', null, '3333', null));
update members set points = 20 where phone like '0100000000%';

insert into rewards (title, points, sort_order, min_participants, winners_count, deduct_points, sponsor_name)
values ('كارت شحن', 5, 1, 3, 2, true, 'متجر النور');
insert into reward_secrets (reward_id, prize_codes, prize_link)
values (pg_temp.reward('كارت شحن'), E'CODE-ONE\r\nCODE-TWO\n', 'https://prize.example/claim');

-- Joining until the minimum starts the countdown -------------------------------
select pg_temp.hdr(pg_temp.t('a'));
select is((draw_join('01000000001', pg_temp.reward('كارت شحن')) -> 'item' ->> 'status'), 'open', 'first entry: open');
select pg_temp.hdr(pg_temp.t('b'));
select draw_join('01000000002', pg_temp.reward('كارت شحن'));
select pg_temp.hdr(pg_temp.t('c'));
select is((draw_join('01000000003', pg_temp.reward('كارت شحن')) -> 'item' ->> 'status'), 'counting',
  'reaching min_participants starts the countdown');
select ok((pg_temp.round('كارت شحن')).draw_at between now() + interval '58 minutes' and now() + interval '60 minutes',
  'the draw is set 59 minutes later');
select is(pg_temp.pts('01000000003'), 15, 'joining deducted the reward points');
select throws_like($$select draw_join('01000000003', pg_temp.reward('كارت شحن'))$$, '%منضم للسحب ده بالفعل%',
  'one entry per member per round');

-- Scheduled run -----------------------------------------------------------------
select is(run_due_draws(), 0, 'nothing runs before draw_at');
select pg_temp.hdr(null);
select is(pg_temp.item(draws_overview(), 'كارت شحن') ->> 'status', 'counting', 'still counting before draw_at');
update draw_rounds set draw_at = now() - interval '1 second' where id = (pg_temp.round('كارت شحن')).id;
select is(run_due_draws(), 1, 'the scheduled job runs the due draw');
select is((pg_temp.round('كارت شحن')).status, 'drawn', 'round is drawn');
select is((pg_temp.round('كارت شحن')).drawn_at, (pg_temp.round('كارت شحن')).draw_at, 'drawn_at = the announced time');
select is(run_due_draws(), 0, 'a drawn round never runs again');

select is((select count(*)::int from draw_winners where round_id = (pg_temp.round('كارت شحن')).id), 2,
  'winners_count = 2 gives exactly two winners');
select is((select array_agg(rank order by rank) from draw_winners where round_id = (pg_temp.round('كارت شحن')).id),
  array[1, 2], 'ranks 1 and 2');
select is((select count(distinct phone)::int from draw_winners where round_id = (pg_temp.round('كارت شحن')).id), 2,
  'two different members');
select ok((select bool_and(w.phone in (select e.phone from draw_entries e where e.round_id = w.round_id))
             from draw_winners w where w.round_id = (pg_temp.round('كارت شحن')).id),
  'winners come from the entries');
select is((select array_agg(prize_code order by rank) from draw_winners where round_id = (pg_temp.round('كارت شحن')).id),
  array['CODE-ONE', 'CODE-TWO'], 'winner N gets code line N');

-- Public view: masked phones only ---------------------------------------------------
select pg_temp.hdr(null);
create temp table overview as select draws_overview() as j;
select is(jsonb_array_length((select pg_temp.item(j, 'كارت شحن') -> 'winners' from overview)), 2, 'both winners are listed');
select ok((select j::text from overview) !~ '0100000000[123]', 'no full phone number in the public overview');
select alike((select pg_temp.item(j, 'كارت شحن') -> 'winners' -> 0 ->> 'phone_hint' from overview), '010•••••00_',
  'phones are masked like 010•••••001');
select ok((select j::text from overview) !~ 'CODE-', 'no prize code in the public overview');

-- Prizes: winners only ----------------------------------------------------------
create temp table won as
  select w.phone, w.rank, (select who from tok t where t.who = case w.phone when '01000000001' then 'a'
                                                                        when '01000000002' then 'b' else 'c' end) as who
    from draw_winners w where w.round_id = (pg_temp.round('كارت شحن')).id;
create temp table lost as
  select e.phone, case e.phone when '01000000001' then 'a' when '01000000002' then 'b' else 'c' end as who
    from draw_entries e
   where e.round_id = (pg_temp.round('كارت شحن')).id and e.phone not in (select phone from won);
select is((select count(*)::int from lost), 1, 'one entry did not win');

select pg_temp.hdr(pg_temp.t((select who from won where rank = 1)));
select is(my_prize((pg_temp.round('كارت شحن')).id) ->> 'code', 'CODE-ONE', 'the first winner gets their code');
select is(my_prize((pg_temp.round('كارت شحن')).id) ->> 'link', 'https://prize.example/claim', 'and the prize link');
select isnt((select claimed_at from draw_winners where rank = 1 and round_id = (pg_temp.round('كارت شحن')).id), null,
  'claimed_at is recorded');
select pg_temp.hdr(pg_temp.t((select who from lost)));
select throws_like(format('select my_prize(%L)', (pg_temp.round('كارت شحن')).id), 'الجايزة دي للفايز بس',
  'a member who did not win cannot get the prize');
select pg_temp.hdr(null);
select throws_ok(format('select my_prize(%L)', (pg_temp.round('كارت شحن')).id), '28000', null,
  'no session, no prize');

-- One code shared by every winner ---------------------------------------------------
update members set points = 20 where phone like '0100000000%';
insert into rewards (title, points, sort_order, min_participants, winners_count, deduct_points)
values ('كود واحد', 1, 2, 2, 2, false);
insert into reward_secrets (reward_id, prize_codes) values (pg_temp.reward('كود واحد'), 'SAME');
select pg_temp.hdr(pg_temp.t('a'));
select draw_join('01000000001', pg_temp.reward('كود واحد'));
select pg_temp.hdr(pg_temp.t('b'));
select draw_join('01000000002', pg_temp.reward('كود واحد'));
select pg_temp.admin(true);
select lives_ok(format('select admin_draw_action(%L, %L)', pg_temp.reward('كود واحد'), 'draw_now'),
  'admin draw_now runs immediately');
select is((select array_agg(prize_code) from draw_winners where round_id = (pg_temp.round('كود واحد')).id),
  array['SAME', 'SAME'], 'a single code goes to every winner');
select is(pg_temp.pts('01000000001'), 20, 'deduct_points = false keeps the balance');

-- New round refunds an unfinished round -------------------------------------------
insert into rewards (title, points, sort_order, min_participants, winners_count, deduct_points)
values ('مرتجع', 4, 3, 10, 1, true);
select pg_temp.admin(false);
select pg_temp.hdr(pg_temp.t('a'));
select draw_join('01000000001', pg_temp.reward('مرتجع'));
select pg_temp.hdr(pg_temp.t('b'));
select draw_join('01000000002', pg_temp.reward('مرتجع'));
select is(pg_temp.pts('01000000002'), 16, 'points deducted on entry');
select pg_temp.hdr(null);
select throws_like(format('select admin_draw_action(%L, %L)', pg_temp.reward('مرتجع'), 'new_round'),
  'لا تملك صلاحية%', 'only admins can restart a round');
select pg_temp.admin(true);
select lives_ok(format('select admin_draw_action(%L, %L)', pg_temp.reward('مرتجع'), 'new_round'), 'admin starts a new round');
select is(array[pg_temp.pts('01000000001'), pg_temp.pts('01000000002')], array[20, 20],
  'every entry got its points back');
select is((select array_agg(status order by status) from draw_rounds where reward_title = 'مرتجع'),
  array['cancelled', 'open'], 'old round cancelled, a fresh round is open');

-- Results stay 3 days, then a new round starts ----------------------------------------
select pg_temp.admin(false);
update draw_rounds set drawn_at = now() - interval '3 days 1 minute' where id = (pg_temp.round('كارت شحن')).id;
select pg_temp.hdr(null);
select draws_overview();
select is((select array_agg(status order by status) from draw_rounds where reward_title = 'كارت شحن'),
  array['drawn', 'open'], 'after 3 days the reward gets a new open round');

-- Editing a reward can start the countdown ---------------------------------------------
select pg_temp.hdr(pg_temp.t('a'));
select draw_join('01000000001', pg_temp.reward('مرتجع'));
update rewards set min_participants = 1 where title = 'مرتجع';
select is((pg_temp.round('مرتجع')).status, 'counting', 'lowering the minimum below the entries starts counting');

-- Live updates and privacy ----------------------------------------------------------------
select ok(exists (select 1 from pg_publication_tables
                   where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'draw_rounds'),
  'draw_rounds changes are published to Realtime');
select ok(exists (select 1 from cron.job where jobname = 'fw-run-due-draws' and schedule = '* * * * *'),
  'pg_cron runs due draws every minute');
set local role anon;
select ok((select count(*) from draw_rounds) > 0, 'visitors can read rounds (needed for live updates)');
select is((select count(*)::int from draw_winners), 0, 'visitors cannot read winners (phones, codes)');
reset role;

select * from finish();
rollback;

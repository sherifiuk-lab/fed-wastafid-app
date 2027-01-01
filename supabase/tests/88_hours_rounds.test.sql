-- Rounds of hours for «تحقيق الربح», and a draw that is full. Run with: supabase test db
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(41);

create function pg_temp.hdr(p_token text) returns void language sql as $$
  select set_config('request.headers',
                    json_build_object('x-fw-token', coalesce(p_token, ''), 'cf-connecting-ip', '9.9.9.9')::text, true);
$$;
create temp table tok (who text primary key, token text);
create function pg_temp.keep(p_who text, p_payload jsonb) returns void language sql as $$
  insert into tok values (p_who, p_payload ->> 'token') on conflict (who) do update set token = excluded.token;
$$;
create function pg_temp.as_(p_who text) returns void language sql as $$
  select pg_temp.hdr((select token from tok where who = p_who)) $$;
-- Hours of a day, as the counter would leave them.
create function pg_temp.hours(p_phone text, p_ago int, p_hours numeric) returns void language sql as $$
  insert into activity_days (phone, day, app_seconds, last_ping_at)
  values (p_phone, _cairo_today() - p_ago, (p_hours * 3600)::int, now())
  on conflict (phone, day) do update set app_seconds = excluded.app_seconds;
$$;
create function pg_temp.r(p_phone text, p_key text) returns text language sql as $$
  select my_wallet(p_phone) -> 'round' ->> p_key $$;
-- As if these days had passed since the last conversion, with nothing else moved.
create function pg_temp.cooldown_over(p_phone text) returns void language sql as $$
  update wallet_tx set created_at = now() - interval '29 days' where phone = p_phone;
  update wallet_tx set created_at = created_at - interval '40 days'
   where phone = p_phone and id <> (select id from wallet_tx where phone = p_phone order by id desc limit 1);
$$;

insert into settings (key, value) values
  ('monetize_enabled', '1'), ('monetize_block_points', '100'), ('monetize_block_piasters', '100'),
  ('monetize_min_points', '100'), ('monetize_max_points', '100'), ('monetize_min_hours', '3'),
  ('monetize_max_hours', '90'), ('monetize_min_followers', '0'), ('monetize_cooldown_days', '28'),
  ('monetize_month_budget', '100000000'), ('monetize_person_month_cap', '100000000')
on conflict (key) do update set value = excluded.value;

select pg_temp.hdr(null);
select pg_temp.keep('new', register_account('جديد', '01000000881', null, '1111', null));
select pg_temp.keep('old8', register_account('قديم تمانية', '01000000882', null, '2222', null));
select pg_temp.keep('old5', register_account('قديم خمسة', '01000000883', null, '3333', null));
select set_config('fw.points_reason', 'share', true);
update members set points = points + 100000 where phone like '0100000088%';
select set_config('fw.points_reason', '', true);

-- A member who came after ---------------------------------------------------------
select pg_temp.as_('new');
select pg_temp.hours('01000000881', 1, 2);
select is(pg_temp.r('01000000881', 'met'), 'false', 'two hours of three: not yet');
select is((my_wallet('01000000881') ->> 'seconds')::int, 7200, 'the first round counts the last 30 days');
select pg_temp.hours('01000000881', 0, 8);
select is(pg_temp.r('01000000881', 'met'), 'true', 'three reached');
select is(pg_temp.r('01000000881', 'days_left'), '30', 'for 30 days');
update activity_days set day = day - 40 where phone = '01000000881';
select is(pg_temp.r('01000000881', 'met'), 'true', 'they stay reached while those days go by');
select ok((my_wallet('01000000881') ->> 'hours')::numeric >= 3, 'older apps see them reached too');
select ok((my_wallet('01000000881') ->> 'eligible')::boolean, 'eligible');
select is((my_level('01000000881') ->> 'seconds')::int, 0, 'the level keeps its own 30 days');

update hours_rounds set until_day = _cairo_today() where phone = '01000000881';
select is(pg_temp.r('01000000881', 'days_left'), '0', 'the last day still counts');
select is(pg_temp.r('01000000881', 'met'), 'true', 'until it ends');
update hours_rounds set until_day = _cairo_today() - 1 where phone = '01000000881';
select is(pg_temp.r('01000000881', 'met'), 'false', 'after it the hours are counted again');
select is(pg_temp.r('01000000881', 'expired'), 'true', 'and the app can say so');
select throws_like($$select wallet_convert('01000000881')$$, '%', 'no conversion then');

select pg_temp.hours('01000000881', 0, 10);
select is(pg_temp.r('01000000881', 'met'), 'true', 'reached again');
select lives_ok($$select wallet_convert('01000000881')$$, 'converts');
select is((my_wallet('01000000881') ->> 'seconds')::int, 0, 'the next round starts from zero, same day');
select is(my_wallet('01000000881') -> 'rules' ->> 'min_hours', '6', 'and asks for twice as much');
select pg_temp.hours('01000000881', 0, 12);
select is((my_wallet('01000000881') ->> 'seconds')::int, 7200, 'only what came after the conversion');
select pg_temp.hours('01000000881', 0, 17);
select is(pg_temp.r('01000000881', 'met'), 'true', 'reached while waiting for the next conversion');
select is((my_wallet('01000000881') ->> 'eligible')::boolean, false, 'but not before its day');
select is(pg_temp.r('01000000881', 'days_left'), '58', 'the 30 days start when conversion opens');

-- Members from before ---------------------------------------------------------------
insert into hours_kept (phone, seconds, day, day_seconds, until_day) values
  ('01000000882', 8 * 3600, _cairo_today() - 1, 0, _cairo_today() + 59),
  ('01000000883', 5 * 3600, _cairo_today() - 1, 3600, _cairo_today() + 59);
select pg_temp.hours('01000000883', 1, 1);
select pg_temp.as_('old8');
select is(pg_temp.r('01000000882', 'met'), 'true', 'eight kept hours: the first is reached');
select is(pg_temp.r('01000000882', 'days_left'), '59', 'for as long as the hours are kept');
select wallet_convert('01000000882');
select is(pg_temp.r('01000000882', 'met'), 'true', 'and so is the second');
select pg_temp.cooldown_over('01000000882');
select lives_ok($$select wallet_convert('01000000882')$$, 'converts the second time');
select is((my_wallet('01000000882') ->> 'seconds')::int, 0, 'the third starts from zero');
select is(pg_temp.r('01000000882', 'met'), 'false', 'and is not reached');
select is(pg_temp.r('01000000882', 'kept_until'), null, 'nothing is kept for it');

select pg_temp.as_('old5');
select wallet_convert('01000000883');
select is((my_wallet('01000000883') ->> 'seconds')::int, 5 * 3600, 'five kept hours: the second starts at five of six');
select pg_temp.hours('01000000883', 0, 1);
select is(pg_temp.r('01000000883', 'met'), 'true', 'one more hour reaches it');
update hours_rounds set until_day = null, met_day = null where phone = '01000000883';
update hours_kept set until_day = _cairo_today() - 1 where phone = '01000000883';
select is((my_wallet('01000000883') ->> 'seconds')::int, 3600, 'after 60 days only the new hours are left');

-- Reminders ---------------------------------------------------------------------------
update hours_rounds set until_day = _cairo_today() + 100;
update hours_rounds set round = 1, until_day = _cairo_today() + 7 where phone = '01000000883';
select is(send_convert_reminders(), 1, 'seven days before');
select is(send_convert_reminders(), 0, 'once');
update hours_rounds set until_day = _cairo_today() + 1 where phone = '01000000883';
select is(send_convert_reminders(), 1, 'and the day before');
select is((select count(*)::int from user_notifications where phone = '01000000883' and data ? 'wallet'
            and title like '⏳%'), 2, 'two messages in all');
delete from hours_rounds where phone = '01000000882';
update activity_days set last_ping_at = now() where phone = '01000000883';
update hours_rounds set until_day = null, met_day = null where phone = '01000000883';
select pg_temp.hours('01000000883', 0, 9);
select mark_hours_rounds();
select isnt((select until_day from hours_rounds where phone = '01000000883'), null,
  'the hours are marked without opening the page');

-- A full draw ---------------------------------------------------------------------------
insert into rewards (title, points, sort_order, min_participants) values ('سحب كامل', 1, 1, 2);
select pg_temp.as_('new');
select is(draw_join('01000000881', (select id from rewards where title = 'سحب كامل')) -> 'item' ->> 'takes', 'true',
  'one of two: it takes more');
select pg_temp.as_('old8');
select is(draw_join('01000000882', (select id from rewards where title = 'سحب كامل')) -> 'item' ->> 'takes', 'false',
  'full');
select pg_temp.as_('old5');
select throws_like($$select draw_join('01000000883', (select id from rewards where title = 'سحب كامل'))$$,
  '%العدد اكتمل%', 'no one gets in after the number');
update draw_rounds set min_participants = 5 where reward_title = 'سحب كامل';
select lives_ok($$select draw_join('01000000883', (select id from rewards where title = 'سحب كامل'))$$,
  'a countdown that started early still takes people');

select ok(not has_table_privilege('anon', 'hours_rounds', 'select')
          and not has_function_privilege('anon', 'send_convert_reminders()', 'execute')
          and not has_function_privilege('authenticated', 'mark_hours_rounds()', 'execute'),
  'visitors reach none of it');

select * from finish();
rollback;

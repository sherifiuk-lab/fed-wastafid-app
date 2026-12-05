-- Points rules (HANDOFF §4): contacts sent to the admin, link opens, sign-ups from a link,
-- the daily cap, and draw entry deductions. Run with: supabase test db
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(42);

-- These checks count from the old single starting point (welcome points: 16_welcome_and_waves).
update settings set value = '1'::jsonb where key = 'welcome_points';

create function pg_temp.hdr(p_token text, p_ip text) returns void language sql as $$
  select set_config('request.headers',
                    json_build_object('x-fw-token', coalesce(p_token, ''), 'cf-connecting-ip', p_ip)::text, true);
$$;
create temp table tok (who text primary key, token text);
create function pg_temp.keep(p_who text, p_payload jsonb) returns void language sql as $$
  insert into tok values (p_who, p_payload ->> 'token') on conflict (who) do update set token = excluded.token;
$$;
create function pg_temp.t(p_who text) returns text language sql as $$ select token from tok where who = p_who $$;
create function pg_temp.pts(p_phone text) returns int language sql as $$
  select points from members where phone = p_phone $$;

select pg_temp.hdr(null, '10.0.0.1');
select pg_temp.keep('owner', register_account('صاحب الرابط', '01011111111', null, '1111', null));
select pg_temp.keep('other', register_account('عضو تاني', '01099999999', null, '2222', null));

-- Contacts sent to the admin ---------------------------------------------
select pg_temp.hdr(pg_temp.t('owner'), '10.0.0.1');
select is(
  add_members('01011111111', '[
    {"name":"سعيد","phone":"01022222222"},
    {"name":"","phone":"01133333333"},
    {"name":"أنا","phone":"01011111111"},
    {"name":"غلط","phone":"123"},
    {"name":"مسجل","phone":"01099999999"}
  ]'::jsonb),
  '{"added": 2, "earned": 2, "known": ["01099999999"], "points": 3, "capped": false}'::jsonb,
  'each new number = +1; own, invalid and known numbers earn nothing');
select is(pg_temp.pts('01011111111'), 3, 'points were added to the sender');
select is((select invited_by from members where phone = '01022222222'), 'صاحب الرابط (01011111111)',
  'the new number is saved with invited_by = "Name (phone)"');
select is((select name from members where phone = '01133333333'), 'عضو', 'a missing name becomes «عضو»');
select is((select count(*)::int from contacts where owner_phone = '01011111111'), 3,
  'the numbers are kept in the sender''s contacts (not their own number)');
select is(
  add_members('01011111111', '[{"name":"سعيد","phone":"01022222222"}]'::jsonb) -> 'earned', '0'::jsonb,
  'sending the same number again earns nothing');
select is(check_phones(array['01022222222', '01055555555']), array['01022222222'],
  'check_phones returns the numbers the admin already has');

update settings set value = '3' where key = 'points_per_contact';
select is(
  add_members('01011111111', '[{"name":"نور","phone":"01544444444"}]'::jsonb) -> 'earned', '3'::jsonb,
  'points_per_contact comes from settings');
update settings set value = '1' where key = 'points_per_contact';
select is(pg_temp.pts('01011111111'), 6, 'balance after the setting change');
select is(my_contacts_sent('01011111111'), '{"sent": 3, "per_contact": 1}'::jsonb,
  'my_contacts_sent counts the numbers that reached the admin');
select throws_like(
  format($$select add_members('01011111111', %L::jsonb)$$,
         (select jsonb_agg(jsonb_build_object('phone', '010' || lpad(g::text, 8, '0'))) from generate_series(1, 501) g)),
  '%أكبر من 500%', 'at most 500 numbers per request');
select pg_temp.hdr(pg_temp.t('other'), '10.0.0.1');
select throws_ok($$select add_members('01011111111', '[]'::jsonb)$$, '28000', null,
  'only the owner''s session can send their contacts');

-- Link opens ------------------------------------------------------------
select pg_temp.hdr(null, '20.0.0.1');
select is(track_open('01022222222', null, 'device-0001'), '{"counted": false}'::jsonb,
  'a link owner without a PIN earns nothing');
select is(track_open('01011111111', null, 'x'), '{"counted": false}'::jsonb, 'invalid device id is ignored');
select is(track_open('01011111111', null, 'device-0001'), '{"awarded": 1, "counted": true}'::jsonb,
  'first open from a new device = +1');
select is(pg_temp.pts('01011111111'), 7, 'the owner got the point');
select is(track_open('01011111111', null, 'device-0001'), '{"counted": false}'::jsonb,
  'the same device and ad count once');
select is(track_open('01011111111', null, 'device-0002'), '{"awarded": 0, "counted": true}'::jsonb,
  'another device on the same network: counted, no point (once per network per 24h)');
select pg_temp.hdr(null, '20.0.0.2');
select is(track_open('01011111111', null, 'device-0003'), '{"awarded": 1, "counted": true}'::jsonb,
  'a different network earns again');
select is(
  track_open('01011111111', '00000000-0000-0000-0000-00000000dead', 'device-0004') -> 'counted', 'true'::jsonb,
  'an unknown ad id still counts');
select is((select ad_key from ad_opens where device_id = 'device-0004'), '',
  'an unknown ad is recorded as the plain invite link');
select pg_temp.hdr(pg_temp.t('owner'), '20.0.0.9');
select is(track_open('01011111111', null, 'device-0005'), '{"self": true, "counted": false}'::jsonb,
  'the owner opening their own link earns nothing');

-- Daily cap of opens and sign-ups: the points of new numbers are tested in 24 ---------
delete from contact_awards;
update settings set value = '3' where key = 'daily_points_cap';
select pg_temp.hdr(null, '20.0.0.3');
select is(track_open('01011111111', null, 'device-0006') -> 'awarded', '1'::jsonb, 'reaches the cap of 3');
select pg_temp.hdr(null, '20.0.0.4');
select is(track_open('01011111111', null, 'device-0007'), '{"awarded": 0, "counted": true}'::jsonb,
  'over the daily cap: counted, no point');
select is(pg_temp.pts('01011111111'), 9, 'balance = 6 + 3 opens');
update settings set value = '20' where key = 'daily_points_cap';
update settings set value = '0' where key = 'points_per_open';
select pg_temp.hdr(null, '20.0.0.5');
select is(track_open('01011111111', null, 'device-0008'), '{"awarded": 0, "counted": true}'::jsonb,
  'points_per_open = 0 turns open points off');
update settings set value = '1' where key = 'points_per_open';
select pg_temp.hdr(pg_temp.t('owner'), '1.1.1.1');
select is(my_share_stats('01011111111') - 'per_ad' - 'contacts',
  '{"signups": 0, "daily_cap": 20, "open_points": 3, "opens_today": 7, "opens_total": 7, "points_today": 3, "signup_points": 0}'::jsonb,
  'my_share_stats reflects opens and today''s points');

-- Sign-ups from a link -------------------------------------------------------
select pg_temp.hdr(null, '30.0.0.1');
select ok(register_account('جديد ١', '01200000001', 'صاحب الرابط (01011111111)', '1234', '01011111111') ? 'token',
  'sign-up from a link');
select is(pg_temp.pts('01011111111'), 14, 'the link owner gets points_per_signup = 5');
select is((select awarded from referral_signups where new_phone = '01200000001'), 5, 'recorded with the award');
select ok(register_account('جديد ٢', '01200000002', null, '1234', '01011111111') ? 'token',
  'second sign-up from the same network');
select is((select awarded from referral_signups where new_phone = '01200000002'), 0,
  'same network within 24h: recorded, no bonus');
select is(pg_temp.pts('01011111111'), 14, 'balance unchanged');
select register_account('جديد ٣', '01200000003', null, '1234', '01022222222');
select is((select count(*)::int from referral_signups where new_phone = '01200000003'), 0,
  'a link owner without a PIN gets no sign-up credit');
update settings set value = '9' where key = 'daily_points_cap';
select pg_temp.hdr(null, '30.0.0.2');
select register_account('جديد ٤', '01200000004', null, '1234', '01011111111');
select is((select awarded from referral_signups where new_phone = '01200000004'), 0,
  'the daily cap also limits sign-up bonuses (3 opens + 5 + 5 > 9)');
update settings set value = '20' where key = 'daily_points_cap';
select pg_temp.hdr(pg_temp.t('owner'), '1.1.1.1');
select is((my_share_stats('01011111111') ->> 'signups')::int, 3, 'sign-ups are counted');

-- Joining a draw ---------------------------------------------------------------
insert into rewards (title, points, sort_order, deduct_points, min_participants)
values ('بتخصم', 4, 10, true, 50), ('مابتخصمش', 4, 11, false, 50);
select ok((draw_join('01011111111', (select id from rewards where title = 'بتخصم')) ->> 'ok')::boolean,
  'join a draw that deducts');
select is(pg_temp.pts('01011111111'), 10, 'points were deducted (14 - 4)');
select is((select points_paid from draw_entries where phone = '01011111111'
            and round_id in (select id from draw_rounds where reward_title = 'بتخصم')), 4, 'points_paid = 4');
select lives_ok($$select draw_join('01011111111', (select id from rewards where title = 'مابتخصمش'))$$,
  'join a draw that does not deduct');
select is(pg_temp.pts('01011111111'), 10, 'balance unchanged when deduct_points = false');
select pg_temp.hdr(pg_temp.t('other'), '1.1.1.1');
select throws_like($$select draw_join('01099999999', (select id from rewards where title = 'بتخصم'))$$,
  'نقاطك مش كفاية%', 'the server refuses a join without enough points');

select * from finish();
rollback;

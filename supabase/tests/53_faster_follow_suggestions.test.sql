-- Faster follow suggestions (20270123000000_faster_follow_suggestions): inviter_phone,
-- last month's ⭐ kept in follow_stars, same suggestions as before. Run with: supabase test db
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(14);

create function pg_temp.hdr(p_token text) returns void language sql as $$
  select set_config('request.headers',
                    json_build_object('x-fw-token', coalesce(p_token, ''), 'cf-connecting-ip', '9.9.8.8')::text, true);
$$;
create temp table tok (who text primary key, token text);
create function pg_temp.keep(p_who text, p_payload jsonb) returns void language sql as $$
  insert into tok values (p_who, p_payload ->> 'token') on conflict (who) do update set token = excluded.token;
$$;
create function pg_temp.t(p_who text) returns text language sql as $$ select token from tok where who = p_who $$;
create function pg_temp.sources(p_phone text) returns jsonb language sql as $$
  select coalesce(jsonb_object_agg(x ->> 'name', x ->> 'source'), '{}')
    from jsonb_array_elements(follow_suggestions(p_phone)) x $$;

-- inviter_phone ----------------------------------------------------------------------
select pg_temp.hdr(null);
select pg_temp.keep('inv', register_account('منير داعي', '01011110001', null, '1111', null));
select pg_temp.keep('new', register_account('نادر جديد', '01011110002', 'منير داعي (01011110001)', '2222', null));
select is((select inviter_phone from members where phone = '01011110002'), '01011110001',
  'inviter_phone is read from invited_by');
select is((select inviter_phone from members where phone = '01011110001'), null::text,
  'no inviter, no inviter_phone');
update members set invited_by = 'حد تاني (01011110009)' where phone = '01011110002';
select is((select inviter_phone from members where phone = '01011110002'), '01011110009',
  'inviter_phone follows invited_by');
update members set invited_by = 'منير داعي (01011110001)' where phone = '01011110002';
select throws_ok($$update members set inviter_phone = '01000000000' where phone = '01011110002'$$,
  '428C9', null, 'inviter_phone cannot be written by hand');

-- Suggestions: whom I invited, who invited me, my contacts --------------------------------
delete from member_follows where follower in ('01011110001', '01011110002')
                              or followee in ('01011110001', '01011110002');
select pg_temp.keep('c', register_account('كمال جهة', '01011110003', null, '3333', null));
insert into contacts (owner_phone, phone, name) values ('01011110002', '01011110003', 'كمال');
select pg_temp.hdr(pg_temp.t('inv'));
select is(pg_temp.sources('01011110001') ->> 'نادر جديد', 'tree', 'the member I invited is suggested');
select pg_temp.hdr(pg_temp.t('new'));
select is(pg_temp.sources('01011110002') ->> 'منير داعي', 'inviter', 'the member who invited me comes first');
select is(pg_temp.sources('01011110002') ->> 'كمال جهة', 'contact', 'my contacts are suggested');

-- Last month's ⭐ ----------------------------------------------------------------------
select _refresh_follow_stars();
select is((select count(*)::int from follow_stars where month = _last_month_start()), 1,
  'a month without new follows still counts as refreshed');
select is(_follow_badge('01011110001'), null::text, 'and gives nobody a ⭐');
delete from follow_stars where true;
update members set governorate = 'أسوان' where phone in ('01011110001', '01011110002', '01011110003');
insert into members (name, phone, pin_hash)
select 'متابع ' || g, '0102222000' || g, 'x' from generate_series(0, 5) g;
insert into member_follows (follower, followee, created_at)
select '0102222000' || g, '01011110003', (public._last_month_start() + interval '3 days')::timestamp at time zone 'Africa/Cairo'
  from generate_series(0, 5) g;

select is(_follow_badge('01011110003'), 'star', 'without fresh stars, ⭐ is computed live as before');
select _refresh_follow_stars();
select is((select phone from follow_stars where governorate = 'أسوان'), '01011110003',
  'the refresh keeps one star per governorate');
select is(_follow_badge('01011110003'), 'star', 'with fresh stars, ⭐ comes from follow_stars');
select is(_follow_badge('01011110001'), null::text, 'no ⭐ for the others');

select ok(exists (select 1 from cron.job where jobname = 'fw-follow-stars'),
  'the stars are refreshed every hour');

select * from finish();
rollback;

-- More followers: invite = friends, suggestions, follow all, badges, board, follow-back. Run with: supabase test db
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(11);

create function pg_temp.hdr(p_token text) returns void language sql as $$
  select set_config('request.headers',
                    json_build_object('x-fw-token', coalesce(p_token, ''), 'cf-connecting-ip', '9.9.9.9')::text, true);
$$;
create temp table tok (who text primary key, token text);
create function pg_temp.keep(p_who text, p_payload jsonb) returns void language sql as $$
  insert into tok values (p_who, p_payload ->> 'token') on conflict (who) do update set token = excluded.token;
$$;
create function pg_temp.t(p_who text) returns text language sql as $$ select token from tok where who = p_who $$;
create function pg_temp.id(p_phone text) returns uuid language sql as $$ select id from members where phone = p_phone $$;

select pg_temp.hdr(null);
select pg_temp.keep('a', register_account('أحمد علي', '01000000001', null, '1111', null));
-- «بسمة» joins from «أحمد»'s tree: they follow each other right away.
select pg_temp.keep('b', register_account('بسمة زكي', '01000000002', 'أحمد علي (01000000001)', '2222', null));
select is((select count(*)::int from member_follows
            where (follower, followee) in (('01000000001', '01000000002'), ('01000000002', '01000000001'))),
  2, 'joining from an invite makes both follow each other');

select pg_temp.keep('c', register_account('كريم سامي', '01000000003', null, '3333', null));
update members set governorate = 'الفيوم' where phone in ('01000000001', '01000000002', '01000000003');

select pg_temp.hdr(pg_temp.t('c'));
select ok(exists (select 1 from jsonb_array_elements(follow_suggestions('01000000003')) x
                   where x ->> 'name' = 'أحمد علي'),
  'suggestions reach beyond my tree (my governorate, the most followed)');
select is(follow_many('01000000003', array[pg_temp.id('01000000001'), pg_temp.id('01000000002')]) ->> 'followed',
  '2', '«تابع الكل» follows them all');

-- A shared profile link works before signing in, with no phone number.
select pg_temp.hdr(null);
select is(public_member_card(pg_temp.id('01000000001')) ->> 'name', 'أحمد علي', 'a shared profile card is public');
select ok(not (public_member_card(pg_temp.id('01000000001')) ? 'phone'), 'without the phone number');

-- 10 followers: 🌱.
insert into members (name, phone, pin_hash)
select 'عضو ' || g, '0109000000' || g, 'x' from generate_series(0, 9) g;
insert into member_follows (follower, followee) select '0109000000' || g, '01000000001' from generate_series(0, 9) g;
select is(_follow_badge('01000000001'), 'sprout', '10 followers: 🌱');
select pg_temp.hdr(pg_temp.t('c'));
select is(public.member_profile('01000000003', pg_temp.id('01000000001')) ->> 'badge', 'sprout',
  'the badge shows on the member''s card');

select pg_temp.hdr(pg_temp.t('a'));
select is(follow_leaderboard('01000000001') -> 'top' -> 0 ->> 'name', 'أحمد علي', 'the board ranks new followers');

-- «تابعهم برضه»: once, then not again for 3 days.
select ok(send_followback_reminders() >= 1, 'members with followers to follow back are reminded');
select is((select count(*)::int from user_notifications where phone = '01000000001' and data ? 'followback'), 1,
  'once');
select send_followback_reminders();
select is((select count(*)::int from user_notifications where phone = '01000000001' and data ? 'followback'), 1,
  'and not again within 3 days');

select * from finish();
rollback;

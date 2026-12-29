-- Pieces of a broadcast as reels (20270228000000_live_clips.sql).
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(15);

create function pg_temp.as_(p_who text) returns void language plpgsql as $$
begin
  perform set_config('request.headers', json_build_object(
    'x-fw-token', coalesce((select token from tok where who = p_who), ''), 'cf-connecting-ip', '9.9.9.7')::text, true);
end $$;
create temp table tok (who text primary key, token text);
select pg_temp.as_('');
insert into tok select 'h', register_account('متجر النور', '01000000761', null, '1111', null) ->> 'token';
insert into tok select 'a', register_account('منى', '01000000762', null, '2222', null) ->> 'token';
insert into live_streams (id, host, title, status, started_at)
values ('00000000-0000-4000-8000-000000000761', '01000000761', 'عروض', 'live', now());

create temp table f (k text primary key, url text);
create function pg_temp.up(p_who text, p_phone text, p_k text, p_ext text) returns void language plpgsql as $$
begin
  perform pg_temp.as_(p_who);
  insert into f select p_k, 'https://x.supabase.co/storage/v1/object/public/ads/' || request_story_media(p_phone, p_ext);
end $$;
select pg_temp.up('h', '01000000761', 'one', 'mp4');
select pg_temp.up('h', '01000000761', 'two', 'webm');
select pg_temp.up('h', '01000000761', 'pic', 'jpg');
select pg_temp.up('a', '01000000762', 'hers', 'mp4');
create function pg_temp.clip(p_phone text, p_k text) returns uuid language sql as $$
  select live_clip(p_phone, '00000000-0000-4000-8000-000000000761', (select url from f where k = p_k), 720, 1280,
                   (select url from f where k = 'pic')) $$;

select throws_ok($$select pg_temp.clip('01000000762', 'hers')$$, 'P0001', null, 'not from the broadcast of another');
select throws_ok($$select pg_temp.clip('01000000761', 'one')$$, '28000', null, 'nor in their name');
select pg_temp.as_('h');
select throws_ok($$select pg_temp.clip('01000000761', 'hers')$$, 'P0001', null, 'only a file the host uploaded');
select throws_ok($$select pg_temp.clip('01000000761', 'pic')$$, 'P0001', null, 'and only a video');
select isnt(pg_temp.clip('01000000761', 'one'), null, 'a piece is posted');
select is((select body || '|' || reel_type || '|' || (reel_poster <> '')::text from posts where author = '01000000761'),
  'من البث المباشر: عروض|video|true', 'as a reel with its title and still');
select is(pg_temp.clip('01000000761', 'one'), (select id from posts where author = '01000000761'),
  'sent again: the same post');
update live_streams set status = 'ended', ended_at = now(), ended_by = 'host';
select pg_temp.clip('01000000761', 'two');
select is((select count(*)::int from posts where author = '01000000761' and body like '%(2)'), 1,
  'the last piece comes after the end, numbered');
select is((select count(*)::int from stories where author = '01000000761'), 0, 'no story is made');
delete from posts where author = '01000000761';
update live_streams set ended_at = now() - interval '2 hours';
select throws_ok($$select pg_temp.clip('01000000761', 'two')$$, 'P0001', null, 'not hours later');
update live_streams set ended_at = now(), ended_by = 'admin';
select throws_ok($$select pg_temp.clip('01000000761', 'two')$$, 'P0001', null, 'nor when the admin stopped it');

update live_streams set status = 'live', ended_at = null, ended_by = null, last_seen_at = now();
update settings set value = '0'::jsonb where key = 'live_on';
select is(live_share_card('00000000-0000-4000-8000-000000000761'), null, 'a trial by the admin is not shown to strangers');
update settings set value = '1'::jsonb where key = 'live_on';
select is(live_share_card('00000000-0000-4000-8000-000000000761') - 'image',
  '{"id": "00000000-0000-4000-8000-000000000761", "name": "متجر النور", "title": "عروض", "live": true}'::jsonb,
  'a shared link shows who and what, and nothing private');
update live_streams set status = 'ended', ended_by = 'host';
select is(live_share_card('00000000-0000-4000-8000-000000000761') ->> 'live', 'false', 'then that it is over');
update live_streams set ended_by = 'admin';
select is(live_share_card('00000000-0000-4000-8000-000000000761'), null, 'and nothing once the admin stopped it');

select * from finish();
rollback;

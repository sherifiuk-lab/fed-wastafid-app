-- Advertisers can publish YouTube, Facebook, TikTok and Instagram video links. Run with: supabase test db
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(6);

create function pg_temp.hdr(p_token text) returns void language sql as $$
  select set_config('request.headers',
                    json_build_object('x-fw-token', coalesce(p_token, ''), 'cf-connecting-ip', '9.9.9.9')::text, true);
$$;
create function pg_temp.admin(p_on boolean) returns void language sql as $$
  select set_config('request.jwt.claim.sub', case when p_on then '00000000-0000-0000-0000-0000000000ad' else '' end, true),
         set_config('request.jwt.claims',
                    case when p_on then '{"sub":"00000000-0000-0000-0000-0000000000ad","role":"authenticated"}' else '' end, true);
$$;
create function pg_temp.save(p_url text) returns jsonb language sql as $$
  select advertiser_save_ad('01000000041', null, p_url, '', 'فيديو', '', '', now() + interval '3 days');
$$;

insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000ad', 'admin@test.local');
insert into admins (user_id) values ('00000000-0000-0000-0000-0000000000ad');

select pg_temp.hdr(null);
create temp table tok as
  select register_account('معلن فيديو', '01000000041', null, '1111', null) ->> 'token' as token;
select pg_temp.admin(true);
select admin_set_member_roles('01000000041', true, null);
select pg_temp.admin(false);
select pg_temp.hdr((select token from tok));

select ok((pg_temp.save('https://youtube.com/playlist?list=RD9YzG5nVc6sg') ->> 'id') is not null,
  'YouTube playlists and mixes');
select ok((pg_temp.save('https://www.facebook.com/shop/videos/123/') ->> 'id') is not null,
  'Facebook videos');
select ok((pg_temp.save('https://vm.tiktok.com/ZMabc/') ->> 'id') is not null,
  'TikTok share links');
select ok((pg_temp.save('https://www.instagram.com/reel/C0deAbc/') ->> 'id') is not null,
  'Instagram reels');
select throws_like($$select pg_temp.save('https://evil.example/facebook.com/x')$$,
  '%ارفع صورة%', 'other sites are still refused');
select throws_like($$select pg_temp.save('https://notfacebook.com/x')$$,
  '%ارفع صورة%', 'look-alike hosts are refused');

select * from finish();
rollback;

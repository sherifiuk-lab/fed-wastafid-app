-- admin_advertisers: the advertisers list with their numbers, for admins only.

begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(7);

create function pg_temp.hdr(p_token text, p_ip text default '9.9.9.9') returns void language sql as $$
  select set_config('request.headers',
                    json_build_object('x-fw-token', coalesce(p_token, ''), 'cf-connecting-ip', p_ip)::text, true);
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

insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000ad', 'admin@test.local');
insert into admins (user_id) values ('00000000-0000-0000-0000-0000000000ad');
select pg_temp.hdr(null);
select pg_temp.keep('adv', register_account('متجر النور', '01000000801', null, '1111', null));
select pg_temp.keep('fan', register_account('متابع', '01000000802', null, '1111', null));
select pg_temp.keep('plain', register_account('عضو عادي', '01000000803', null, '1111', null));
update members set can_advertise = true where phone = '01000000801';
insert into ads (url, media_type, title, description, owner_phone, status)
values ('https://cdn.test/a.jpg', 'image', 'إعلان 1', '', '01000000801', 'published'),
       ('https://cdn.test/b.jpg', 'image', 'إعلان 2', '', '01000000801', 'pending');
insert into follows (follower_phone, advertiser_phone) values ('01000000802', '01000000801');
insert into coupons (title, points_cost, quantity, remaining, owner_phone, status, expires_at)
values ('كوبون', 5, 3, 3, '01000000801', 'published', now() + interval '3 days');

select pg_temp.admin(false);
select throws_ok($$select admin_advertisers()$$, null, null, 'only admins');
select pg_temp.admin(true);
select is((admin_advertisers() ->> 'total')::int, 1, 'only members who may advertise');
select is(admin_advertisers() -> 'rows' -> 0 ->> 'name', 'متجر النور', 'the advertiser is listed');
select is((admin_advertisers() -> 'rows' -> 0 ->> 'ads_published')::int, 1, 'published ads counted');
select is((admin_advertisers() -> 'rows' -> 0 ->> 'ads_pending')::int, 1, 'pending ads counted');
select is((admin_advertisers() -> 'rows' -> 0 ->> 'followers')::int, 1, 'followers counted');
select is(jsonb_array_length(admin_advertisers('عضو') -> 'rows'), 0, 'search filters by name');

select * from finish();
rollback;

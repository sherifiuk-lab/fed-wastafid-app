-- =====================================================================
-- Migration 33: a member's profile («بروفايل العضو»).
--   member_profile(): any registered member can open another member's page (followed or not):
--   two names, photo, governorate, the follow counts, and their «شجرة» (registered members only,
--   by members.id; never a phone number, points or birthday date).
--   Blocked either way, banned or not registered: «العضو ده مش متاح».
--   follow_member(): same arguments; «متابع جديد» now opens the follower's page.
-- Re-runnable; nothing is renamed or removed (HANDOFF §0 rule 6).
-- =====================================================================

create or replace function public.member_profile(p_phone text, p_target uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_t public.members;
begin
  perform public._require_me(p_phone);
  select * into v_t from public.members m where m.id = p_target;
  if not found or v_t.pin_hash is null
     or (v_t.banned_until is not null and v_t.banned_until > now() and v_t.phone <> p_phone)
     or exists (select 1 from public.member_blocks b
                 where (b.blocker = v_t.phone and b.blocked = p_phone)
                    or (b.blocker = p_phone and b.blocked = v_t.phone)) then
    raise exception 'العضو ده مش متاح';
  end if;
  return public._member_card(p_phone, v_t.phone) || jsonb_build_object(
    'me', v_t.phone = p_phone,
    'joined_at', coalesce(v_t.registered_at, v_t.created_at),
    'birthday', (coalesce(v_t.show_birthday_badge, false) and v_t.birth_month is not null
                 and public._next_birthday(v_t.birth_day, v_t.birth_month, public._cairo_today()) = public._cairo_today()),
    'followers_count', (select count(*) from public.member_follows f where f.followee = v_t.phone),
    'following_count', (select count(*) from public.member_follows f where f.follower = v_t.phone),
    'tree', coalesce((
      select jsonb_agg(public._member_card(p_phone, x.phone) || jsonb_build_object('me', x.phone = p_phone)
                       order by (x.phone = p_phone) desc, x.at desc)
        from (select m.phone, coalesce(m.registered_at, m.created_at) as at
                from public.members m
               where m.phone <> v_t.phone and m.pin_hash is not null
                 and (m.banned_until is null or m.banned_until < now())
                 and (m.invited_by like '%(' || v_t.phone || ')'
                      or m.phone in (select r.new_phone from public.referral_signups r
                                      where r.inviter_phone = v_t.phone))
                 and not exists (select 1 from public.member_blocks b
                                  where (b.blocker = p_phone and b.blocked = m.phone)
                                     or (b.blocker = m.phone and b.blocked = p_phone))
               order by coalesce(m.registered_at, m.created_at) desc
               limit 300) x), '[]'::jsonb));
end;
$$;

create or replace function public.follow_member(p_phone text, p_target uuid, p_on boolean default true)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_t   public.members;
  v_me  public.members;
begin
  perform public._require_me(p_phone);
  select * into v_t from public.members m where m.id = p_target;
  if not found or v_t.pin_hash is null or v_t.phone = p_phone
     or (v_t.banned_until is not null and v_t.banned_until > now()) then
    raise exception 'العضو ده مش متاح';
  end if;
  if not coalesce(p_on, true) then
    delete from public.member_follows where follower = p_phone and followee = v_t.phone;
    return public._member_card(p_phone, v_t.phone);
  end if;
  if exists (select 1 from public.member_blocks b
              where (b.blocker = v_t.phone and b.blocked = p_phone)
                 or (b.blocker = p_phone and b.blocked = v_t.phone)) then
    raise exception 'العضو ده مش متاح';
  end if;
  if (select count(*) from public.member_follows f
       where f.follower = p_phone and f.created_at > now() - interval '24 hours') >= 200 then
    raise exception 'تابعت ناس كتير النهارده، كمّل بكرة';
  end if;
  insert into public.member_follows (follower, followee) values (p_phone, v_t.phone)
  on conflict do nothing;
  -- «بدأ يتابعك» once per pair.
  insert into public.follow_notices (follower, followee) values (p_phone, v_t.phone)
  on conflict do nothing;
  if found then
    select * into v_me from public.members m where m.phone = p_phone;
    perform public._notify(v_t.phone, 'system',
      'متابع جديد: ' || array_to_string((regexp_split_to_array(trim(v_me.name), '\s+'))[1:2], ' '),
      'افتح صفحته وتابعه برضه علشان تبقوا أصحاب.',
      jsonb_build_object('follow', v_me.id, 'route', '/u/' || v_me.id::text),
      not exists (select 1 from public.user_notifications n
                   where n.phone = v_t.phone and n.data ? 'follow'
                     and n.created_at > now() - interval '1 hour'));
  end if;
  return public._member_card(p_phone, v_t.phone);
end;
$$;

revoke execute on function public.member_profile(text, uuid) from public, anon, authenticated;
grant execute on function public.member_profile(text, uuid) to anon, authenticated;

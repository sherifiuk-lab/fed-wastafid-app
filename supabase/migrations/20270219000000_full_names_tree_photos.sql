-- Full names in «خواطر» and on statuses (a shop's or a person's whole name, as on their page),
-- and members' photos in «شجرتي». The short "first two words" stays only where a name sits
-- inside a sentence (who reacted, notifications).

create or replace function public._member_card(p_me text, p_phone text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  return (
    select jsonb_build_object(
      'id', m.id,
      'name', regexp_replace(trim(m.name), '\s+', ' ', 'g'),
      'avatar', coalesce(m.avatar, ''),
      'governorate', coalesce(m.governorate, ''),
      'following', exists (select 1 from public.member_follows f where f.follower = p_me and f.followee = m.phone),
      'follows_me', exists (select 1 from public.member_follows f where f.follower = m.phone and f.followee = p_me),
      'badge', public._follow_badge(m.phone))
    from public.members m where m.phone = p_phone);
end;
$$;

create or replace function public._story_author(p_phone text)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
           'id', m.id,
           'name', regexp_replace(trim(m.name), '\s+', ' ', 'g'),
           'avatar', coalesce(m.avatar, ''))
    from public.members m where m.phone = p_phone;
$$;

create or replace function public.my_tree(p_phone text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public._require_me(p_phone);
  return coalesce((
    select jsonb_agg(
             jsonb_build_object('name', t.name, 'phone', t.phone, 'id', t.id,
                                'avatar', case when t.pin_hash is not null then coalesce(t.avatar, '') else '' end,
                                'following', exists (select 1 from public.member_follows f
                                                      where f.follower = p_phone and f.followee = t.phone),
                                'follows_me', exists (select 1 from public.member_follows f
                                                       where f.follower = t.phone and f.followee = p_phone),
                                'registered', t.pin_hash is not null,
                                'at', coalesce(t.registered_at, t.created_at),
                                'birthday', (coalesce(t.show_birthday_badge, false) and t.birth_month is not null and public._next_birthday(t.birth_day, t.birth_month, public._cairo_today()) = public._cairo_today()))
             order by (t.pin_hash is not null) desc, coalesce(t.registered_at, t.created_at) desc)
      from (select m.*
              from public.members m
             where m.phone <> p_phone
               and (m.invited_by like '%(' || p_phone || ')'
                    or m.phone in (select r.new_phone from public.referral_signups r
                                    where r.inviter_phone = p_phone))
             limit 1000) t
  ), '[]'::jsonb);
end;
$$;

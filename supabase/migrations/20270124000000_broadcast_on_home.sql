-- Admin notice also on Home (owner request, 2026-12-12).
-- admin_broadcast_v3 = admin_broadcast_v2 + p_on_home. With p_on_home the notice carries
-- data.home = true, and the app shows it once as a card at the top of Home until the member closes
-- it or taps its button (both = mark_notifications_read, so it never comes back, on any device).
-- Optional button on the card (p_button): one of the app's own places/actions, or 'link' with an
-- https address (p_button_url). p_button_label replaces the default wording on the button.
-- No new table and no new request from members: Home reads the notifications list the app already
-- loads every minute. Sending stays one INSERT … SELECT in the usual waves.
-- admin_broadcast_v2 stays as it is for old clients. Re-runnable.

create or replace function public.admin_broadcast_v3(
  p_title text, p_body text, p_advertiser_id uuid default null, p_on_home boolean default false,
  p_button text default null, p_button_label text default null, p_button_url text default null)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_title text := left(trim(coalesce(p_title, '')), 80);
  v_body  text := left(trim(coalesce(p_body, '')), 300);
  v_adv   public.members;
  v_data  jsonb := jsonb_build_object('route', '/notifications');
  v_count integer;
  v_btn   text := nullif(trim(coalesce(p_button, '')), '');
  v_label text := left(trim(coalesce(p_button_label, '')), 30);
  v_url   text := left(trim(coalesce(p_button_url, '')), 500);
begin
  if not public.is_admin() then
    raise exception 'لا تملك صلاحية تنفيذ هذه العملية';
  end if;
  if v_title = '' then
    raise exception 'اكتب عنوان للإشعار';
  end if;
  if p_advertiser_id is not null then
    select * into v_adv from public.members m where m.id = p_advertiser_id and m.can_advertise;
    if not found then
      raise exception 'المعلن ده مش موجود';
    end if;
    v_data := v_data || jsonb_build_object('promo', jsonb_build_object(
      'id', v_adv.id, 'name', v_adv.name, 'governorate', v_adv.governorate,
      'coupons', exists (select 1 from public.coupons c
                          where c.owner_phone = v_adv.phone and c.status = 'published' and c.remaining > 0
                            and (c.expires_at is null or c.expires_at > now())),
      'rewards', exists (select 1 from public.rewards w where w.owner_phone = v_adv.phone),
      'link', coalesce(v_adv.links ->> 0, '')));
  end if;
  if coalesce(p_on_home, false) then
    v_data := v_data || jsonb_build_object('home', true);
    if v_btn is not null then
      if v_btn not in ('contacts', 'share', 'coupons', 'draw', 'prizes', 'leaders', 'points', 'level',
                       'wallet', 'khawater', 'tree', 'follow_back', 'advertiser', 'link') then
        raise exception 'الزر ده مش معروف';
      end if;
      if v_btn = 'advertiser' and v_adv.id is null then
        raise exception 'اختار المعلن الأول';
      end if;
      if v_btn = 'link' and v_url !~* '^https://[^\s]+$' then
        raise exception 'اكتب رابط صحيح يبدأ بـ https://';
      end if;
      v_data := v_data || jsonb_build_object('button', jsonb_strip_nulls(jsonb_build_object(
        'action', v_btn,
        'label', nullif(v_label, ''),
        'url', case when v_btn = 'link' then v_url end,
        'id', case when v_btn = 'advertiser' then v_adv.id end)));
    end if;
  end if;
  insert into public.user_notifications (phone, kind, title, body, data, push_at)
  select w.phone, 'system', v_title, v_body, v_data, now() + public._wave_delay(w.n, w.total)
    from public._wave_members(null) w
   where v_adv.phone is null or w.phone <> v_adv.phone;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

revoke execute on function public.admin_broadcast_v3(text, text, uuid, boolean, text, text, text) from public, anon, authenticated;
grant execute on function public.admin_broadcast_v3(text, text, uuid, boolean, text, text, text) to authenticated;

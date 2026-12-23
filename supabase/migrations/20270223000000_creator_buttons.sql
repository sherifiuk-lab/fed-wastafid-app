-- «أنشئ إعلان / كوبون / جايزة» on «شجرتي» (23 Dec 2026, the owner's request):
--   1. approving an advertiser request also lets them create coupons and prizes;
--   2. an advertiser can edit their own coupons and prizes.
--
-- Editing never hurts someone who already paid with points:
--   * a coupon that somebody bought and has not received yet keeps its title and details, and can't
--     end earlier; the number can't go below what was sold;
--   * a prize whose current draw has participants keeps its name, details and price, and can't get
--     fewer winners or ask for more participants.
-- With the admin's review on, new words wait for approval. An edited live prize keeps running with
-- its old details until then (the request goes back to «pending», reward_id still points at it).
--
-- Existing RPCs keep their names and arguments. Re-runnable.
-- Undo: drop the functions marked NEW, and run the previous versions of the others again
--       (admin_review_advertiser_request, _approve_reward_request, admin_review_reward_request,
--       _reward_request_link_ad, _notify_coupon_review).

-- An edit of a coupon that was live before is not «a new coupon» for the followers.
alter table public.coupons add column if not exists was_published boolean not null default false;

-- 1. Approving an advertiser opens coupons and prizes too -------------------------------------------
create or replace function public.admin_review_advertiser_request(
  p_id uuid, p_approve boolean, p_note text default ''::text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_r   public.advertiser_requests;
  v_cat uuid;
begin
  if not public.is_admin() then
    raise exception 'لا تملك صلاحية تنفيذ هذه العملية';
  end if;
  select * into v_r from public.advertiser_requests where id = p_id for update;
  if not found or v_r.status <> 'pending' then
    raise exception 'الطلب ده اتراجع قبل كده';
  end if;
  if p_approve then
    v_cat := coalesce(public._category_for(null, null, v_r.new_category), v_r.category_id);
    update public.members
       set can_advertise = true,
           can_create_coupons = true,
           can_create_rewards = true,
           name = v_r.name,
           advertiser_category_id = v_cat
     where phone = v_r.phone;
    update public.advertiser_requests
       set status = 'approved', decided_at = now(), category_id = v_cat
     where id = p_id;
    perform public._notify(v_r.phone, 'system', 'بقيت معلن ✓',
                           'افتح «شجرتي» وأنشئ أول إعلان أو كوبون أو جايزة ليك.',
                           jsonb_build_object('route', '/tree'));
  else
    update public.advertiser_requests
       set status = 'rejected', decided_at = now(), review_note = left(trim(coalesce(p_note, '')), 200)
     where id = p_id;
    perform public._notify(v_r.phone, 'system', 'طلب المعلن اترفض',
                           coalesce(nullif(left(trim(coalesce(p_note, '')), 200), ''), 'كلّم الإدارة لو محتاج تفاصيل.'),
                           jsonb_build_object('route', '/notifications'));
  end if;
end;
$$;

-- 2. Coupons ----------------------------------------------------------------------------------------
create or replace function public._notify_coupon_review()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name text;
begin
  if new.owner_phone is null or new.status is not distinct from old.status then
    return new;
  end if;
  if new.status = 'published' and old.status = 'pending' then
    perform public._notify(new.owner_phone, 'system', 'اتنشر الكوبون ✓', '«' || new.title || '»',
                           jsonb_build_object('route', '/rewards/coupons'));
    if not new.was_published then
      select m.name into v_name from public.members m where m.phone = new.owner_phone;
      perform public._notify_followers(new.owner_phone, 'كوبون جديد من ' || coalesce(v_name, ''),
                                       '«' || new.title || '»', '/rewards/coupons');
    end if;
  elsif new.status = 'rejected' then
    perform public._notify(new.owner_phone, 'system', 'الكوبون اترفض',
      '«' || new.title || '»' || coalesce(': ' || nullif(new.review_note, ''), ''), jsonb_build_object('route', '/tree'));
  end if;
  return new;
end;
$$;

-- NEW. Somebody bought it and has not received it yet.
create or replace function public._coupon_waiting(p_id uuid)
returns boolean
language sql
stable security definer
set search_path = public
as $$
  select exists (select 1 from public.coupon_redemptions r where r.coupon_id = p_id and r.used_at is null);
$$;

-- NEW. my_coupon_offers plus what the edit form needs.
create or replace function public.my_coupon_offers_v2(p_phone text)
returns jsonb
language plpgsql
stable security definer
set search_path = public
as $$
begin
  perform public._require_me(p_phone);
  return coalesce((
    select jsonb_agg(o.item || jsonb_build_object(
             'description', c.description, 'ad_id', c.ad_id, 'governorate', c.governorate,
             'locked', public._coupon_waiting(c.id)) order by o.n)
      from jsonb_array_elements(public.my_coupon_offers(p_phone)) with ordinality o(item, n)
      join public.coupons c on c.id = (o.item ->> 'id')::uuid), '[]'::jsonb);
end;
$$;

-- NEW. The owner changes their coupon.
create or replace function public.advertiser_edit_coupon(
  p_phone text, p_id uuid, p_title text, p_description text, p_points integer, p_quantity integer,
  p_expires_at timestamptz, p_ad_id uuid, p_governorate text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_c       public.coupons;
  v_title   text := left(trim(coalesce(p_title, '')), 120);
  v_desc    text := left(trim(coalesce(p_description, '')), 2000);
  v_words   boolean;
  v_waiting boolean;
  v_sold    integer;
  v_status  text;
  v_name    text;
begin
  perform public._require_me(p_phone);
  perform public._require_coupon_maker(p_phone);
  perform public._require_own_ad(p_phone, p_ad_id);
  -- The same lock redeem_coupon takes: nobody buys while the coupon changes.
  select * into v_c from public.coupons c where c.id = p_id and c.owner_phone = p_phone for update;
  if not found then
    raise exception 'الكوبون ده مش بتاعك';
  end if;
  if v_title = '' then
    raise exception 'اكتب عنوان للكوبون';
  end if;
  if coalesce(p_points, 0) not between 1 and 100000 or coalesce(p_quantity, 0) not between 1 and 100000 then
    raise exception 'راجع النقاط والعدد';
  end if;
  if p_expires_at is null or p_expires_at <= now() or p_expires_at > now() + interval '365 days' then
    raise exception 'اختار تاريخ انتهاء الكوبون (لحد سنة)';
  end if;
  v_sold := v_c.quantity - v_c.remaining;
  if p_quantity < v_sold then
    raise exception 'اتباع % من الكوبون ده، العدد ماينفعش يقل عن كده', v_sold;
  end if;
  v_words := v_title <> v_c.title or v_desc <> v_c.description;
  v_waiting := public._coupon_waiting(p_id);
  if v_waiting and v_words then
    raise exception 'فيه ناس اشترت الكوبون ولسه ما استلمتش، فالعنوان والتفاصيل ماينفعش يتغيروا دلوقتي';
  end if;
  -- The form sends whole minutes.
  if v_waiting and v_c.expires_at > now()
     and p_expires_at < date_trunc('minute', v_c.expires_at) then
    raise exception 'فيه ناس اشترت الكوبون ولسه ما استلمتش، تقدر تمد التاريخ بس';
  end if;
  v_status := case when not public._needs_approval() then 'published'
                   when v_c.status = 'published' and not v_words then 'published'
                   else 'pending' end;
  update public.coupons
     set title = v_title, description = v_desc, points_cost = p_points, quantity = p_quantity,
         remaining = p_quantity - v_sold, expires_at = p_expires_at, ad_id = p_ad_id,
         governorate = left(trim(coalesce(p_governorate, '')), 40),
         was_published = was_published or v_c.status = 'published',
         status = v_status, review_note = ''
   where id = p_id;
  select m.name into v_name from public.members m where m.phone = p_phone;
  insert into public.admin_notifications (title, body)
  values (case when v_status = 'pending' then 'تعديل كوبون مستني موافقتك' else 'معلن عدّل كوبون' end,
          v_name || ' (' || p_phone || '): ' || v_title);
  return jsonb_build_object('id', p_id, 'status', v_status);
end;
$$;

-- 3. Prizes -----------------------------------------------------------------------------------------
-- A waiting edit must not move the live prize to another ad before the admin approves it.
create or replace function public._reward_request_link_ad()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.status = 'approved' and new.reward_id is not null and new.ad_id is not null then
    update public.rewards set ad_id = new.ad_id where id = new.reward_id;
  end if;
  return new;
end;
$$;

-- NEW. The current draw has participants (their points are already paid).
create or replace function public._reward_has_entrants(p_reward_id uuid)
returns boolean
language sql
stable security definer
set search_path = public
as $$
  select exists (select 1 from public.draw_rounds d join public.draw_entries e on e.round_id = d.id
                  where d.reward_id = p_reward_id and d.status in ('open', 'counting'));
$$;

-- NEW. Refuses new prize details that are worse for people already in the draw.
create or replace function public._check_reward_edit(
  p_reward_id uuid, p_title text, p_description text, p_points integer, p_min integer, p_winners integer)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_w public.rewards;
begin
  -- The same lock the draw takes: nobody joins in between.
  perform pg_advisory_xact_lock(hashtext('fw-draw-' || p_reward_id::text));
  select * into v_w from public.rewards w where w.id = p_reward_id;
  if not found or not public._reward_has_entrants(p_reward_id) then
    return;
  end if;
  if p_title <> v_w.title or p_description <> coalesce(v_w.description, '') or p_points <> v_w.points then
    raise exception 'فيه ناس اشتركت في السحب، فالاسم والتفاصيل والنقاط ماينفعش يتغيروا دلوقتي';
  end if;
  if p_winners < v_w.winners_count then
    raise exception 'فيه ناس اشتركت في السحب، عدد الفايزين ماينفعش يقل عن %', v_w.winners_count;
  end if;
  if p_min > v_w.min_participants then
    raise exception 'فيه ناس اشتركت في السحب، عدد المشتركين المطلوب ماينفعش يزيد عن %', v_w.min_participants;
  end if;
end;
$$;

create or replace function public._approve_reward_request(p_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_req    public.reward_requests;
  v_reward uuid;
  v_name   text;
begin
  select * into v_req from public.reward_requests r where r.id = p_id for update;
  if not found or v_req.status = 'approved' then
    return v_req.reward_id;
  end if;
  -- An edit of a live prize: change it in place (its draw goes on).
  if v_req.reward_id is not null then
    perform public._check_reward_edit(v_req.reward_id, v_req.title, v_req.description, v_req.points,
                                      v_req.min_participants, v_req.winners_count);
    insert into public.reward_secrets (reward_id, prize_codes, prize_link)
    values (v_req.reward_id, v_req.prize_codes, v_req.prize_link)
    on conflict (reward_id) do update
      set prize_codes = excluded.prize_codes, prize_link = excluded.prize_link;
    update public.rewards
       set title = v_req.title, description = v_req.description, points = v_req.points,
           min_participants = v_req.min_participants, winners_count = v_req.winners_count,
           countdown_minutes = v_req.countdown_minutes, contact_email = v_req.contact_email,
           ad_id = v_req.ad_id
     where id = v_req.reward_id;
    update public.reward_requests
       set status = 'approved', reviewed_at = now(), review_note = ''
     where id = p_id;
    return v_req.reward_id;
  end if;
  select m.name into v_name from public.members m where m.phone = v_req.owner_phone;
  insert into public.rewards (title, description, points, sort_order, min_participants, winners_count,
                              sponsor_name, deduct_points, countdown_minutes, owner_phone, contact_email)
  values (v_req.title, v_req.description, v_req.points,
          coalesce((select max(w.sort_order) + 1 from public.rewards w), 0),
          v_req.min_participants, v_req.winners_count,
          coalesce(nullif(v_req.sponsor_name, ''), v_name, ''), true,
          v_req.countdown_minutes, v_req.owner_phone, v_req.contact_email)
  returning id into v_reward;
  insert into public.reward_secrets (reward_id, prize_codes, prize_link)
  values (v_reward, v_req.prize_codes, v_req.prize_link);
  update public.reward_requests
     set status = 'approved', reward_id = v_reward, reviewed_at = now(), review_note = ''
   where id = p_id;
  return v_reward;
end;
$$;

create or replace function public.admin_review_reward_request(
  p_id uuid, p_approve boolean, p_note text default ''::text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_req public.reward_requests;
begin
  if not public.is_admin() then
    raise exception 'لا تملك صلاحية تنفيذ هذه العملية';
  end if;
  select * into v_req from public.reward_requests r where r.id = p_id;
  if not found then
    raise exception 'الطلب غير موجود';
  end if;
  if p_approve then
    perform public._approve_reward_request(p_id);
    if v_req.reward_id is not null then
      perform public._notify(v_req.owner_phone, 'system', 'تعديل جايزتك اتنشر ✓',
        'الإدارة وافقت على تعديل «' || v_req.title || '».', jsonb_build_object('route', '/rewards'));
    else
      perform public._notify(v_req.owner_phone, 'system', 'جايزتك اتنشرت ✓',
        'الإدارة وافقت على «' || v_req.title || '» وبقت في الجوايز.', jsonb_build_object('route', '/rewards'));
    end if;
  else
    update public.reward_requests
       set status = 'rejected', review_note = left(trim(coalesce(p_note, '')), 300), reviewed_at = now()
     where id = p_id;
    perform public._notify(v_req.owner_phone, 'system',
      case when v_req.reward_id is not null then 'تعديل جايزتك اترفض' else 'جايزتك اترفضت' end,
      '«' || v_req.title || '»' || coalesce(': ' || nullif(trim(p_note), ''), '') || '.'
        || case when v_req.reward_id is not null then ' الجايزة شغالة زي ما كانت.' else '' end,
      jsonb_build_object('route', '/tree'));
  end if;
  return jsonb_build_object('ok', true);
end;
$$;

-- NEW. my_reward_requests plus what the edit form needs. A live prize shows its real details (the
-- admin may have changed them); a waiting or refused edit shows what the owner wrote.
create or replace function public.my_reward_requests_v2(p_phone text)
returns jsonb
language plpgsql
stable security definer
set search_path = public
as $$
begin
  perform public._require_me(p_phone);
  return coalesce((
    select jsonb_agg(
             jsonb_build_object(
               'id', r.id, 'title', r.title, 'description', r.description, 'points', r.points,
               'min', r.min_participants, 'winners', r.winners_count, 'countdown', r.countdown_minutes,
               'codes', r.prize_codes, 'link', r.prize_link, 'email', r.contact_email, 'ad_id', r.ad_id,
               'status', r.status, 'review_note', r.review_note, 'created_at', r.created_at,
               'reward_id', r.reward_id,
               'locked', r.reward_id is not null and public._reward_has_entrants(r.reward_id))
             || case when r.status = 'approved' and w.id is not null then jsonb_build_object(
               'title', w.title, 'description', coalesce(w.description, ''), 'points', w.points,
               'min', w.min_participants, 'winners', w.winners_count, 'countdown', w.countdown_minutes,
               'codes', coalesce(s.prize_codes, ''), 'link', coalesce(s.prize_link, ''),
               'email', coalesce(w.contact_email, ''), 'ad_id', w.ad_id) else '{}'::jsonb end
             order by r.created_at desc)
      from public.reward_requests r
      left join public.rewards w on w.id = r.reward_id
      left join public.reward_secrets s on s.reward_id = w.id
     where r.owner_phone = p_phone), '[]'::jsonb);
end;
$$;

-- NEW. The owner changes their prize (waiting, refused or live).
create or replace function public.member_edit_reward(
  p_phone text, p_id uuid, p_title text, p_description text, p_points integer, p_min integer,
  p_winners integer, p_countdown integer, p_codes text, p_link text, p_email text, p_ad_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_r     public.reward_requests;
  v_title text    := left(trim(coalesce(p_title, '')), 120);
  v_desc  text    := left(trim(coalesce(p_description, '')), 2000);
  v_codes text    := trim(coalesce(p_codes, ''));
  v_link  text    := left(trim(coalesce(p_link, '')), 500);
  v_email text    := left(lower(trim(coalesce(p_email, ''))), 200);
  v_least integer := public._setting_int('advertiser_min_reward_points', 5);
  v_name  text;
begin
  perform public._require_me(p_phone);
  if not exists (select 1 from public.members m where m.phone = p_phone and m.can_create_rewards) then
    raise exception 'ماعندكش صلاحية إنشاء جوايز، كلّم الإدارة';
  end if;
  perform public._require_own_ad(p_phone, p_ad_id);
  select * into v_r from public.reward_requests r where r.id = p_id and r.owner_phone = p_phone for update;
  if not found then
    raise exception 'الجايزة دي مش بتاعتك';
  end if;
  if v_title = '' then
    raise exception 'اكتب اسم الجايزة';
  end if;
  if coalesce(p_points, 0) < 1 or coalesce(p_min, 0) not between 1 and 100000
     or coalesce(p_winners, 0) not between 1 and 100 or coalesce(p_countdown, 0) not between 1 and 1439 then
    raise exception 'راجع أرقام الجايزة';
  end if;
  if p_points < v_least then
    raise exception 'أقل عدد نقاط للاشتراك في جايزة معلن هو %', v_least;
  end if;
  if v_link <> '' and v_link !~* '^https?://' then
    raise exception 'الرابط لازم يبدأ بـ https://';
  end if;
  if v_email <> '' and v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'البريد الإلكتروني مش صحيح';
  end if;
  if v_r.reward_id is not null then
    perform public._check_reward_edit(v_r.reward_id, v_title, v_desc, p_points, p_min, p_winners);
  end if;
  if v_codes = '' and v_link = '' then
    select string_agg(public._prize_code(), E'\n') into v_codes from generate_series(1, p_winners);
  end if;
  update public.reward_requests
     set title = v_title, description = v_desc, points = p_points, min_participants = p_min,
         winners_count = p_winners, countdown_minutes = p_countdown, prize_codes = left(v_codes, 20000),
         prize_link = v_link, contact_email = v_email, ad_id = p_ad_id, status = 'pending', review_note = ''
   where id = p_id;
  select m.name into v_name from public.members m where m.phone = p_phone;
  if public._needs_approval() then
    insert into public.admin_notifications (title, body)
    values ('تعديل جايزة مستني موافقتك', v_name || ' (' || p_phone || '): ' || v_title);
    return jsonb_build_object('id', p_id, 'status', 'pending');
  end if;
  perform public._approve_reward_request(p_id);
  insert into public.admin_notifications (title, body)
  values ('معلن عدّل جايزة', v_name || ' (' || p_phone || '): ' || v_title);
  return jsonb_build_object('id', p_id, 'status', 'approved');
end;
$$;

revoke execute on function
  public._coupon_waiting(uuid), public._reward_has_entrants(uuid),
  public._check_reward_edit(uuid, text, text, integer, integer, integer)
  from public, anon, authenticated;
revoke execute on function
  public.my_coupon_offers_v2(text), public.my_reward_requests_v2(text),
  public.advertiser_edit_coupon(text, uuid, text, text, integer, integer, timestamptz, uuid, text),
  public.member_edit_reward(text, uuid, text, text, integer, integer, integer, integer, text, text, text, uuid)
  from public;
grant execute on function
  public.my_coupon_offers_v2(text), public.my_reward_requests_v2(text),
  public.advertiser_edit_coupon(text, uuid, text, text, integer, integer, timestamptz, uuid, text),
  public.member_edit_reward(text, uuid, text, text, integer, integer, integer, integer, text, text, text, uuid)
  to anon, authenticated;
notify pgrst, 'reload schema';

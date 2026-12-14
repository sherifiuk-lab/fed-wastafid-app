-- =====================================================================
-- «خواطر»: «✨ صورة بالذكاء الاصطناعي» (owner's request, 2026-12). Idempotent.
--
-- A member describes a picture (or a change to the post's photo) and Cloudflare Workers AI
-- draws it, free. 3 pictures a day per member (Cairo day), new or changed alike.
--
--   ai_image_ticket(p_phone, p_kind)  the app asks first: a one-time ticket, or a polite
--     «no more today». Answers {"ticket": uuid, "left": n}.
--   ai_image_quota(p_phone)           how many are left today: {"left": n, "limit": 3}.
--   claim_ai_image(p_ticket)          the Cloudflare endpoint (functions/api/ai/image.ts)
--     uses the ticket up, with the publishable key, before drawing. Answers the kind.
--   ai_image_done(p_ticket)           the endpoint says the picture was made.
--
-- The whole app also stops at settings.ai_images_daily_cap a day: 80 to start, inside
-- Cloudflare's free 10,000 daily «neurons» (about 117 a picture, measured Dec 2026), so the
-- account is never billed.
--
-- A day's count is the pictures made, plus tickets still in flight (asked in the last
-- 3 minutes). A picture that failed (refused description, Cloudflare busy) stops counting
-- after those 3 minutes, so the member gets it back. No secret key anywhere: a ticket is a
-- random uuid only its member has.
-- =====================================================================

create table if not exists public.ai_image_tickets (
  id         uuid primary key default gen_random_uuid(),
  phone      text not null,
  kind       text not null check (kind in ('create', 'edit')),
  created_at timestamptz not null default now(),
  claimed_at timestamptz,
  done_at    timestamptz
);
create index if not exists ai_image_tickets_phone_idx
  on public.ai_image_tickets (phone, created_at desc);
create index if not exists ai_image_tickets_day_idx
  on public.ai_image_tickets (created_at desc);

insert into public.settings (key, value) values ('ai_images_daily_cap', '80'::jsonb)
on conflict (key) do nothing;
alter table public.ai_image_tickets enable row level security;
revoke all on table public.ai_image_tickets from public, anon, authenticated;

-- Pictures counted today for this member (see above).
create or replace function public._ai_images_today(p_phone text)
returns integer
language sql
stable
security definer
set search_path = public
as $$
  select count(*)::integer
    from public.ai_image_tickets t
   where t.phone = p_phone
     and t.created_at >= public._cairo_day_start()
     and (t.done_at is not null or t.created_at > now() - interval '3 minutes');
$$;

create or replace function public.ai_image_quota(p_phone text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if p_phone is null then
    raise exception 'انتهت الجلسة، سجّل الدخول مرة أخرى' using errcode = '28000';
  end if;
  perform public._require_me(p_phone);
  return jsonb_build_object('left', greatest(0, 3 - public._ai_images_today(p_phone)), 'limit', 3);
end;
$$;

create or replace function public.ai_image_ticket(p_phone text, p_kind text default 'create')
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_used integer;
  v_id   uuid;
begin
  if p_phone is null then
    raise exception 'انتهت الجلسة، سجّل الدخول مرة أخرى' using errcode = '28000';
  end if;
  perform public._require_me(p_phone);
  if coalesce(p_kind, '') not in ('create', 'edit') then
    raise exception 'طلب غير صحيح';
  end if;
  -- One member at a time per row: two taps at once cannot both pass the limit.
  perform pg_advisory_xact_lock(hashtext('ai_image:' || p_phone));
  v_used := public._ai_images_today(p_phone);
  if v_used >= 3 then
    raise exception 'خلصت صورك النهارده (3 في اليوم)، جرّب بكرة';
  end if;
  if (select count(*) from public.ai_image_tickets t
       where t.created_at >= public._cairo_day_start()
         and (t.done_at is not null or t.created_at > now() - interval '3 minutes'))
     >= coalesce((select (s.value #>> '{}')::integer from public.settings s
                   where s.key = 'ai_images_daily_cap'), 80) then
    raise exception 'خلص رصيد الصور النهارده، جرّب بكرة';
  end if;
  insert into public.ai_image_tickets (phone, kind) values (p_phone, p_kind) returning id into v_id;
  delete from public.ai_image_tickets where created_at < now() - interval '3 days';
  return jsonb_build_object('ticket', v_id, 'left', 3 - v_used - 1);
end;
$$;

create or replace function public.claim_ai_image(p_ticket uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_kind text;
begin
  update public.ai_image_tickets t
     set claimed_at = now()
   where t.id = p_ticket
     and t.claimed_at is null
     and t.created_at > now() - interval '3 minutes'
  returning t.kind into v_kind;
  if v_kind is null then
    raise exception 'إذن الصورة انتهى، جرّب تاني';
  end if;
  return v_kind;
end;
$$;

create or replace function public.ai_image_done(p_ticket uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.ai_image_tickets t
     set done_at = now()
   where t.id = p_ticket and t.claimed_at is not null and t.done_at is null;
  return found;
end;
$$;

revoke execute on function
  public._ai_images_today(text),
  public.ai_image_quota(text),
  public.ai_image_ticket(text, text),
  public.claim_ai_image(uuid),
  public.ai_image_done(uuid)
from public, anon, authenticated;

-- The app (members) and the Cloudflare endpoint call with the publishable key (anon).
grant execute on function
  public.ai_image_quota(text),
  public.ai_image_ticket(text, text),
  public.claim_ai_image(uuid),
  public.ai_image_done(uuid)
to anon, authenticated;

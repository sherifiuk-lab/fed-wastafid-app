-- =====================================================================
-- Account deletion (Google Play requirement, 2026-12). Idempotent.
--
-- * delete_my_account(): a member deletes their own account from the app, after typing their
--   PIN (same lockout as signing in). Works even while banned.
-- * _erase_member(): one place that removes a member's data from every table, used by the
--   member and by the admin's «حذف الحساب» (admin_member_action, same arguments as before).
--
-- Kept on purpose (said in the privacy policy): past draw winners (prize delivery records),
-- the member's number inside other members' trees (their data), and rewards the member
-- created, which stay for the people already entered in them (owner removed).
-- =====================================================================

create or replace function public._erase_member(p_phone text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from public.member_sessions    where phone = p_phone;
  delete from public.push_tokens        where phone = p_phone;
  delete from public.user_notifications where phone = p_phone;
  delete from public.daily_checkins     where phone = p_phone;
  delete from public.follows            where follower_phone = p_phone or advertiser_phone = p_phone;
  delete from public.coupon_redemptions where phone = p_phone;
  delete from public.coupons            where owner_phone = p_phone;
  delete from public.ads                where owner_phone = p_phone;
  delete from public.ad_upload_tickets  where phone = p_phone;
  delete from public.reward_requests    where owner_phone = p_phone;
  update public.rewards set owner_phone = null where owner_phone = p_phone;
  delete from public.contacts           where owner_phone = p_phone;
  delete from public.ad_opens           where sharer_phone = p_phone;
  delete from public.referral_signups   where new_phone = p_phone or inviter_phone = p_phone;
  delete from public.draw_entries
   where phone = p_phone
     and round_id in (select r.id from public.draw_rounds r where r.status in ('open', 'counting'));
  delete from public.claims             where member_phone = p_phone;
  delete from public.members            where phone = p_phone;
end;
$$;

create or replace function public.delete_my_account(p_phone text, p_pin text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_m public.members;
begin
  -- Only from a signed-in device of this number (banned members too: deleting is their right).
  if p_phone is null or public._session_phone() is distinct from p_phone then
    raise exception 'انتهت الجلسة، سجّل الدخول مرة أخرى' using errcode = '28000';
  end if;
  select * into v_m from public.members m where m.phone = p_phone;
  if not found then
    raise exception 'العضو غير موجود';
  end if;

  if v_m.locked_until is not null and v_m.locked_until > now() then
    return jsonb_build_object('error',
      'محاولات كثيرة خاطئة، حاول بعد '
      || ceil(extract(epoch from (v_m.locked_until - now())) / 60) || ' دقيقة');
  end if;
  if v_m.pin_hash is null
     or extensions.crypt(coalesce(p_pin, ''), v_m.pin_hash) <> v_m.pin_hash then
    update public.members
       set failed_logins = case when failed_logins + 1 >= 5 then 0 else failed_logins + 1 end,
           locked_until  = case when failed_logins + 1 >= 5
                                then now() + interval '15 minutes' end
     where phone = p_phone;
    if v_m.failed_logins + 1 >= 5 then
      return jsonb_build_object('error', 'محاولات كثيرة خاطئة، تم قفل الدخول 15 دقيقة');
    end if;
    return jsonb_build_object('error',
      'الكود السري غير صحيح (متبقي ' || (4 - v_m.failed_logins) || ' محاولات)');
  end if;

  perform public._erase_member(p_phone);
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.admin_member_action(
  p_phone text, p_action text, p_days integer default 0, p_reason text default '')
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'لا تملك صلاحية تنفيذ هذه العملية';
  end if;
  if not exists (select 1 from public.members m where m.phone = p_phone) then
    raise exception 'العضو غير موجود';
  end if;

  case p_action
    when 'ban' then
      if coalesce(p_days, 0) < 1 or p_days > 3650 then
        raise exception 'مدة الإيقاف غير صحيحة';
      end if;
      update public.members
         set banned_until = now() + make_interval(days => p_days),
             ban_reason = left(trim(coalesce(p_reason, '')), 120)
       where phone = p_phone;
      delete from public.member_sessions where phone = p_phone;
    when 'unban' then
      update public.members set banned_until = null, ban_reason = '' where phone = p_phone;
    when 'logout' then
      delete from public.member_sessions where phone = p_phone;
    when 'reset_pin' then
      update public.members
         set pin_hash = null, failed_logins = 0, locked_until = null
       where phone = p_phone;
      delete from public.member_sessions where phone = p_phone;
    when 'delete' then
      perform public._erase_member(p_phone);
    else
      raise exception 'إجراء غير معروف';
  end case;

  return jsonb_build_object('ok', true);
end;
$$;

revoke execute on function
  public._erase_member(text),
  public.delete_my_account(text, text)
from public, anon, authenticated;
grant execute on function public.delete_my_account(text, text) to anon, authenticated;

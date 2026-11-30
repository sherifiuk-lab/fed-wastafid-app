-- =====================================================================
-- فيد واستفيد — تحديث 7: رجوع "إرسال جهات الاتصال للإدارة" مع نظام النشر
-- شغّله بعد تحديث 6. آمن لو اتشغّل أكتر من مرة.
-- =====================================================================

-- نقاط كل رقم جديد يوصل للإدارة (الإدارة تقدر تغيّرها من الإعدادات)
insert into public.settings (key, value) values ('points_per_contact', '1'::jsonb)
on conflict (key) do nothing;

-- إرسال جهات الاتصال للإدارة: كل رقم جديد على المجتمع = نقاط للمرسل
-- الرقم بيتسجّل عضو جديد عند الإدارة (invited_by = المرسل)، ولو موجود قبل كده مالوش نقاط
create or replace function public.add_members__impl(p_sender_phone text, p_contacts jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_sender  public.members;
  c         jsonb;
  v_phone   text;
  v_name    text;
  v_ins     integer;
  v_added   integer := 0;
  v_known   text[]  := '{}';
  v_per     integer := greatest(0, public._setting_int('points_per_contact', 1));
  v_points  integer;
begin
  select * into v_sender from public.members where phone = p_sender_phone;
  if not found then
    raise exception 'المرسل غير مسجل';
  end if;
  if jsonb_typeof(p_contacts) <> 'array' or jsonb_array_length(p_contacts) > 500 then
    raise exception 'قائمة الأسماء غير صالحة أو أكبر من 500';
  end if;

  for c in select * from jsonb_array_elements(p_contacts) loop
    v_phone := c ->> 'phone';
    v_name  := left(coalesce(nullif(trim(c ->> 'name'), ''), 'عضو'), 80);
    if v_phone ~ '^01[0125][0-9]{8}$' and v_phone <> p_sender_phone then
      insert into public.contacts (owner_phone, phone, name)
      values (p_sender_phone, v_phone, v_name)
      on conflict do nothing;

      insert into public.members (name, phone, invited_by)
      values (v_name, v_phone, left(v_sender.name || ' (' || v_sender.phone || ')', 120))
      on conflict (phone) do nothing;
      get diagnostics v_ins = row_count;
      if v_ins > 0 then
        v_added := v_added + 1;
      else
        v_known := v_known || v_phone;
      end if;
    end if;
  end loop;

  update public.members
     set points = points + v_added * v_per
   where phone = p_sender_phone
   returning points into v_points;

  if v_added > 0 then
    insert into public.admin_notifications (title, body)
    values ('قائمة أعضاء جديدة (+' || v_added || ')',
            'المرسل: ' || v_sender.name || ' (' || v_sender.phone || ') أضاف ' || v_added || ' عضو جديد.');
  end if;

  return jsonb_build_object('added', v_added, 'earned', v_added * v_per, 'points', v_points, 'known', to_jsonb(v_known));
end;
$$;
revoke all on function public.add_members__impl(text, jsonb) from public, anon, authenticated;

-- الأرقام الموجودة عند الإدارة (مسجلة أو اتبعتت قبل كده) = مالهاش نقاط إرسال
create or replace function public.check_phones(p_phones text[])
returns text[]
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(array_agg(m.phone), '{}')
    from public.members m
   where m.phone = any (p_phones[1:2000]);
$$;
revoke all on function public.check_phones(text[]) from public;
grant execute on function public.check_phones(text[]) to anon, authenticated;

-- إحصائيات العضو: إضافة نقاط الإرسال للإدارة
create or replace function public.my_contacts_sent(p_phone text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public._require_me(p_phone);
  return jsonb_build_object(
    'sent', (select count(*) from public.members where invited_by like '%(' || p_phone || ')'),
    'per_contact', greatest(0, public._setting_int('points_per_contact', 1)));
end;
$$;
revoke all on function public.my_contacts_sent(text) from public;
grant execute on function public.my_contacts_sent(text) to anon, authenticated;

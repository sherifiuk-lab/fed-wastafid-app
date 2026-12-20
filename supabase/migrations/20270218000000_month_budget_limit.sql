-- «ميزانية الشهر»: up to 1 000 000 ج. Amounts are in piasters, and the old ceiling of 999 999
-- piasters stopped the admin at 9 999 ج (12 000 ج was refused as «في رقم مش صح في الإعدادات»).
-- The same function as before (20270109000000_monetize.sql); only that ceiling changes.

create or replace function public.admin_monetize_settings(
  p_enabled boolean, p_block_points integer, p_block_piasters integer, p_min_points integer,
  p_min_hours integer, p_min_followers integer, p_wait_days integer, p_month_budget integer)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'لا تملك صلاحية تنفيذ هذه العملية';
  end if;
  if coalesce(p_block_points, 0) not between 100 and 999999
     or coalesce(p_block_piasters, 0) not between 100 and 999999
     or coalesce(p_min_points, -1) not between 0 and 999999
     or coalesce(p_min_hours, -1) not between 0 and 1000
     or coalesce(p_min_followers, -1) not between 0 and 100000
     or coalesce(p_wait_days, -1) not between 0 and 90
     or coalesce(p_month_budget, -1) not between 0 and 100000000 then
    raise exception 'في رقم مش صح في الإعدادات' using errcode = '22023';
  end if;
  insert into public.settings (key, value) values
    ('monetize_enabled', to_jsonb(case when coalesce(p_enabled, false) then 1 else 0 end)),
    ('monetize_block_points', to_jsonb(p_block_points)),
    ('monetize_block_piasters', to_jsonb(p_block_piasters)),
    ('monetize_min_points', to_jsonb(p_min_points)),
    ('monetize_min_hours', to_jsonb(p_min_hours)),
    ('monetize_min_followers', to_jsonb(p_min_followers)),
    ('monetize_wait_days', to_jsonb(p_wait_days)),
    ('monetize_month_budget', to_jsonb(p_month_budget))
  on conflict (key) do update set value = excluded.value;
  return public.admin_monetize();
end;
$$;

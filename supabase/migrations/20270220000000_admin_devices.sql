-- Two admin views (22 Dec 2026), both read from what the devices already send (app_versions,
-- one row per device: member, platform, last open). Nothing changes in how time is counted.
--   * admin_app_usage(): who uses the Android/iPhone app, the installed site (pwa) and the
--     site in a browser (web), over the last 30 days, with a searchable, paged list.
--   * admin_two_devices(): members whose account opened a second device while their time is
--     bound to another one (activity_devices, 7 days), so that device's time is refused.
--     `stopped` = nothing counted since the second device was opened. Freeing the device is
--     the existing admin_reset_level_device().
-- New functions only; re-runnable.
-- Undo: drop function public.admin_app_usage(text, text, integer, integer);
--       drop function public.admin_two_devices();

create or replace function public._platform_kind(p_platform text)
returns text
language sql
immutable
set search_path = public
as $$
  select case when p_platform in ('android', 'ios') then 'app'
              when p_platform = 'pwa' then 'pwa'
              else 'web' end;
$$;

create or replace function public.admin_app_usage(
  p_kind text default '', p_search text default '', p_offset integer default 0, p_limit integer default 50)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_kind   text := coalesce(p_kind, '');
  v_search text := lower(trim(coalesce(p_search, '')));
begin
  if not public.is_admin() then
    raise exception 'لا تملك صلاحية تنفيذ هذه العملية';
  end if;
  return (
    with opens as (
      select v.member_id, public._platform_kind(v.platform) as kind, v.app, v.last_at
        from public.app_versions v
       where v.last_at > now() - interval '30 days'
    ), per_kind as (
      select o.member_id, o.kind, max(o.last_at) as last_at,
             (array_agg(o.app order by o.last_at desc))[1] as app
        from opens o
        join public.members m on m.id = o.member_id
       group by o.member_id, o.kind
    ), people as (
      select p.member_id, max(p.last_at) as last_at, bool_or(p.kind = v_kind) as has_kind,
             max(p.last_at) filter (where p.kind = v_kind) as kind_at,
             jsonb_agg(jsonb_build_object('kind', p.kind, 'last_at', p.last_at, 'app', p.app)
                       order by p.last_at desc) as uses
        from per_kind p group by p.member_id
    ), found as (
      select m.id, m.name, m.phone, m.governorate, p.uses, coalesce(p.kind_at, p.last_at) as at
        from people p join public.members m on m.id = p.member_id
       where (v_kind = '' or p.has_kind)
         and (v_search = '' or position(v_search in lower(m.name)) > 0
              or position(v_search in m.phone) > 0)
    )
    select jsonb_build_object(
      'members', (select count(*) from people),
      'kinds', (select jsonb_object_agg(k.kind, jsonb_build_object(
                  'members', (select count(*) from per_kind p where p.kind = k.kind),
                  'visitors', (select count(*) from opens o where o.kind = k.kind and o.member_id is null)))
                  from (values ('app'), ('pwa'), ('web')) k(kind)),
      'total', (select count(*) from found),
      'rows', (select coalesce(jsonb_agg(jsonb_build_object(
                 'id', f.id, 'name', f.name, 'phone', f.phone,
                 'governorate', coalesce(f.governorate, ''), 'uses', f.uses)
                 order by f.at desc, f.id), '[]'::jsonb)
                 from (select * from found order by at desc, id
                        offset greatest(0, coalesce(p_offset, 0))
                        limit least(100, greatest(1, coalesce(p_limit, 50)))) f)));
end;
$$;

create or replace function public.admin_two_devices()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'لا تملك صلاحية تنفيذ هذه العملية';
  end if;
  return (
    with other as (
      -- The newest device each member opened after their time was bound to another one.
      select distinct on (d.phone)
             d.phone, d.device_id, d.bound_at, v.platform, v.last_at
        from public.activity_devices d
        join public.members m on m.phone = d.phone
        join public.app_versions v on v.member_id = m.id
       where d.bound_at > now() - interval '7 days'
         and v.device <> d.device_id
         and v.last_at > d.bound_at
       order by d.phone, v.last_at desc
    ), x as (
      select o.*, (select max(a.last_ping_at) from public.activity_days a where a.phone = o.phone) as counted_at
        from other o
    )
    select coalesce(jsonb_agg(jsonb_build_object(
             'phone', m.phone, 'name', m.name, 'governorate', coalesce(m.governorate, ''),
             'stopped', coalesce(x.counted_at < x.last_at, true),
             'counted_at', x.counted_at,
             'bound_kind', (select public._platform_kind(b.platform) from public.app_versions b
                             where b.device = x.device_id),
             'other_kind', public._platform_kind(x.platform),
             'other_at', x.last_at,
             'until', x.bound_at + interval '7 days')
             order by coalesce(x.counted_at < x.last_at, true) desc, x.last_at desc), '[]'::jsonb)
      from x join public.members m on m.phone = x.phone);
end;
$$;

revoke execute on function public._platform_kind(text) from public, anon, authenticated;
do $$
declare
  f text;
begin
  foreach f in array array['admin_app_usage(text, text, integer, integer)', 'admin_two_devices()'] loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

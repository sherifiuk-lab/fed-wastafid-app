-- live_draw_now() of 20270302000000: an advertiser may draw their own prize inside their broadcast
-- before the number is reached, as the admin may. Same rounds, same winners chosen by _run_draw().
-- Re-runnable.
create or replace function public.live_draw_now(p_phone text, p_stream uuid)
returns void language plpgsql volatile security definer set search_path = public as $$
declare
  v_s public.live_streams;
  v_r public.draw_rounds;
begin
  perform public._live_me(p_phone);
  select * into v_s from public.live_streams where id = p_stream and host = p_phone and status = 'live' for update;
  if v_s.id is null then
    raise exception 'البث ده خلص';
  end if;
  if v_s.reward_id is null or not public._live_own_reward(p_phone, v_s.reward_id) then
    raise exception 'الجايزة دي مش متاحة';
  end if;
  v_r := public._ensure_round(v_s.reward_id);
  select * into v_r from public.draw_rounds r where r.id = v_r.id for update;
  if v_r.status not in ('open', 'counting') then
    raise exception 'الجولة دي اتسحبت خلاص';
  end if;
  if not exists (select 1 from public.draw_entries e where e.round_id = v_r.id) then
    raise exception 'مفيش مشتركين لسه';
  end if;
  if v_r.status = 'open' then
    -- now() here, the ten seconds after: a later time would start the full countdown and its notice.
    update public.draw_rounds set status = 'counting', draw_at = now() where id = v_r.id;
    v_r.draw_at := null;
  end if;
  if v_r.draw_at is null or v_r.draw_at > now() + interval '10 seconds' then
    update public.draw_rounds set draw_at = now() + interval '10 seconds' where id = v_r.id;
  end if;
  update public.live_streams set draw_on = true where id = p_stream;
end;
$$;
revoke all on function public.live_draw_now(text, uuid) from public, anon, authenticated;
grant execute on function public.live_draw_now(text, uuid) to anon, authenticated;
notify pgrst, 'reload schema';

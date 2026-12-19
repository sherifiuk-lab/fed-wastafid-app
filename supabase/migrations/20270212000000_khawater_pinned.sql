-- «خواطر»: the admin pins up to 3 public posts to the top of «الكل».
--
--   posts.pinned_at        when it was pinned (null = not pinned). Newest pin shows first.
--   admin_pin_post()       pin or unpin; refuses a 4th pin, a hidden post and a non-public one.
--   posts_pinned()         the pinned posts the member may see, as feed cards. A separate call,
--                          so posts_feed() and old clients stay exactly as they are.
--   admin_posts()          also says which posts are pinned, and has a 'pinned' filter.
-- Re-runnable.

alter table public.posts add column if not exists pinned_at timestamptz;
create index if not exists posts_pinned_idx on public.posts (pinned_at desc) where pinned_at is not null;

create or replace function public.admin_pin_post(p_post uuid, p_pin boolean)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_p public.posts;
begin
  if not public.is_admin() then
    raise exception 'لا تملك صلاحية تنفيذ هذه العملية';
  end if;
  -- One pin at a time, so two admins can never pass the limit together.
  perform pg_advisory_xact_lock(hashtext('fw:posts:pin'));
  select * into v_p from public.posts where id = p_post for update;
  if not found then
    raise exception 'الخاطرة دي مش موجودة';
  end if;
  if coalesce(p_pin, false) then
    if v_p.pinned_at is null then
      if v_p.visibility <> 'public' or v_p.hidden_at is not null then
        raise exception 'تقدر تثبّت خاطرة عامة وظاهرة بس';
      end if;
      if (select count(*) from public.posts p
           where p.pinned_at is not null and p.visibility = 'public' and p.hidden_at is null) >= 3 then
        raise exception 'فيه ٣ خواطر مثبّتة، شيل واحدة الأول';
      end if;
      update public.posts set pinned_at = clock_timestamp() where id = p_post;
    end if;
  else
    update public.posts set pinned_at = null where id = p_post;
  end if;
  return jsonb_build_object(
    'pinned', coalesce(p_pin, false),
    'count', (select count(*) from public.posts p
               where p.pinned_at is not null and p.visibility = 'public' and p.hidden_at is null));
end;
$$;

create or replace function public.posts_pinned(p_phone text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  perform public._require_me(p_phone);
  return coalesce((
    select jsonb_agg(public._post_card(p_phone, x) order by x.pinned_at desc)
      from (select p.* from public.posts p
             where p.pinned_at is not null and p.visibility = 'public' and p.hidden_at is null
               and public._post_visible(p_phone, p)
             order by p.pinned_at desc
             limit 3) x), '[]'::jsonb);
end;
$$;

create or replace function public.admin_posts(p_filter text default 'reported')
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
  return jsonb_build_object(
    'posts', coalesce((
      select jsonb_agg(x order by x.reports desc, x.created_at desc) from (
        select p.id, p.body, p.bg, p.image_url as image, p.visibility, p.created_at,
               p.hidden_at is not null as hidden,
               p.pinned_at is not null as pinned,
               m.name as author, m.phone,
               (select count(*) from public.post_reports r where r.post_id = p.id) as reports,
               (select coalesce(jsonb_agg(distinct r.reason) filter (where r.reason <> ''), '[]'::jsonb)
                  from public.post_reports r where r.post_id = p.id) as reasons
          from public.posts p join public.members m on m.phone = p.author
         where p.visibility <> 'private'
           and case when p_filter = 'recent' then p.created_at > now() - interval '7 days'
                    when p_filter = 'hidden' then p.hidden_at is not null
                    when p_filter = 'pinned' then p.pinned_at is not null
                    else exists (select 1 from public.post_reports r where r.post_id = p.id) end
         order by p.created_at desc limit 100) x), '[]'::jsonb),
    'comments', coalesce((
      select jsonb_agg(x order by x.reports desc, x.created_at desc) from (
        select c.id, c.post_id, c.body, c.created_at, c.hidden_at is not null as hidden,
               m.name as author, m.phone,
               (select count(*) from public.post_reports r where r.comment_id = c.id) as reports
          from public.post_comments c join public.members m on m.phone = c.author
         where case when p_filter = 'hidden' then c.hidden_at is not null
                    when p_filter in ('recent', 'pinned') then false
                    else exists (select 1 from public.post_reports r where r.comment_id = c.id) end
         order by c.created_at desc limit 100) x), '[]'::jsonb));
end;
$$;

revoke execute on function
  public.admin_pin_post(uuid, boolean),
  public.posts_pinned(text),
  public.admin_posts(text)
from public, anon, authenticated;
grant execute on function public.posts_pinned(text) to anon, authenticated;
grant execute on function public.admin_pin_post(uuid, boolean), public.admin_posts(text) to authenticated;

-- «🎵 أضف صوت»: the sounds a member may put on a video before it is published. Re-runnable.
--
-- The phone mixes the sound into the video by itself; the database only keeps the list. `credit` says
-- where a sound came from and under which licence. A sound that came with the app (`builtin`) lives on
-- the site (/sounds/…); one the admin adds goes to the bucket like other admin files.

create table if not exists public.sounds (
  id          uuid primary key default gen_random_uuid(),
  builtin     text unique,
  title       text not null check (char_length(title) between 1 and 80),
  artist      text not null default '' check (char_length(artist) <= 80),
  category    text not null check (category in ('dua', 'tawasheeh', 'music', 'arabic', 'foreign')),
  url         text not null check (url ~ '^https?://'),
  duration_ms integer not null check (duration_ms between 1000 and 1200000),
  credit      text not null default '' check (char_length(credit) <= 300),
  hidden      boolean not null default false,
  created_at  timestamptz not null default now()
);
alter table public.sounds enable row level security;
revoke all on public.sounds from public, anon, authenticated;

create or replace function public.sounds_list()
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', s.id, 'title', s.title, 'artist', s.artist, 'category', s.category, 'url', s.url,
           'duration_ms', s.duration_ms, 'credit', s.credit)
           order by s.builtin is not null, s.created_at desc, s.title), '[]'::jsonb)
    from public.sounds s where not s.hidden;
$$;

create or replace function public.admin_sounds()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then
    raise exception 'لا تملك صلاحية تنفيذ هذه العملية';
  end if;
  return coalesce((select jsonb_agg(to_jsonb(s) - 'builtin' || jsonb_build_object('builtin', s.builtin is not null)
                            order by s.builtin is not null, s.created_at desc, s.title)
                     from public.sounds s), '[]'::jsonb);
end;
$$;

-- A one-time path for one sound file; claim_media_upload() takes it like the others.
create or replace function public.admin_request_sound(p_ext text)
returns text language plpgsql volatile security definer set search_path = public as $$
declare
  v_path text;
begin
  if not public.is_admin() then
    raise exception 'لا تملك صلاحية تنفيذ هذه العملية';
  end if;
  if lower(coalesce(p_ext, '')) not in ('mp3', 'm4a') then
    raise exception 'نوع الملف غير مدعوم';
  end if;
  v_path := 'admin/' || gen_random_uuid() || '.' || lower(p_ext);
  insert into public.ad_upload_tickets (path, phone) values (v_path, '');
  return v_path;
end;
$$;

create or replace function public.admin_add_sound(
  p_title text, p_artist text, p_category text, p_url text, p_duration_ms integer, p_credit text default '')
returns uuid language plpgsql volatile security definer set search_path = public as $$
declare
  v_id uuid;
begin
  if not public.is_admin() then
    raise exception 'لا تملك صلاحية تنفيذ هذه العملية';
  end if;
  if char_length(trim(coalesce(p_title, ''))) not between 1 and 80 then
    raise exception 'اكتب اسم المقطع';
  end if;
  if coalesce(p_category, '') not in ('dua', 'tawasheeh', 'music', 'arabic', 'foreign') then
    raise exception 'اختار نوع المقطع';
  end if;
  if coalesce(p_url, '') !~ '^https?://' or coalesce(p_duration_ms, 0) not between 1000 and 1200000 then
    raise exception 'ملف الصوت مش سليم';
  end if;
  insert into public.sounds (title, artist, category, url, duration_ms, credit)
  values (trim(p_title), left(trim(coalesce(p_artist, '')), 80), p_category, p_url, p_duration_ms,
          left(trim(coalesce(p_credit, '')), 300))
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.admin_hide_sound(p_sound uuid, p_hide boolean)
returns void language plpgsql volatile security definer set search_path = public as $$
begin
  if not public.is_admin() then
    raise exception 'لا تملك صلاحية تنفيذ هذه العملية';
  end if;
  update public.sounds set hidden = coalesce(p_hide, true) where id = p_sound;
end;
$$;

-- Videos that already have the sound keep it: it is part of the file. One that came with the app is
-- only hidden, so the next version of its list does not bring it back.
create or replace function public.admin_delete_sound(p_sound uuid)
returns void language plpgsql volatile security definer set search_path = public as $$
begin
  if not public.is_admin() then
    raise exception 'لا تملك صلاحية تنفيذ هذه العملية';
  end if;
  delete from public.sounds where id = p_sound and builtin is null;
  update public.sounds set hidden = true where id = p_sound;
end;
$$;

-- As before, plus sounds (admin paths only).
create or replace function public.claim_media_upload(p_path text, p_bytes bigint, p_mime text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_path text;
begin
  if coalesce(p_path, '') !~ '^(members|admin)/[0-9a-f-]{36}\.[a-z0-9]{2,4}$' then
    raise exception 'مسار الملف غير صحيح';
  end if;
  if coalesce(p_bytes, 0) < 1 or p_bytes > 52428800 then
    raise exception 'الملف أكبر من 50 ميجا';
  end if;
  -- A sound: only what the admin adds to «أضف صوت».
  if coalesce(p_mime, '') !~ '^(image|video)/[a-z0-9.+-]+$'
     and not (p_path like 'admin/%' and coalesce(p_mime, '') in ('audio/mpeg', 'audio/mp4')) then
    raise exception 'نوع الملف غير مدعوم';
  end if;

  update public.ad_upload_tickets t
     set uploaded_at = now(), bytes = p_bytes, mime = p_mime
   where t.path = p_path
     and t.uploaded_at is null and t.refused_at is null
     and t.created_at > now() - interval '1 hour'
  returning t.path into v_path;

  if v_path is null then
    raise exception 'إذن الرفع انتهى، جرّب تاني';
  end if;
  return true;
end;
$$;

-- As before, plus the sounds, so the nightly cleanup keeps their files.
create or replace function public._media_used()
returns table (path text) language sql stable security definer set search_path = public as $$
  select distinct x.path from (
    select public._media_path(u) as path from public.posts p,
      unnest(array[p.image_url, p.reel_url, p.reel_poster, p.share_image]) u
    union all select public._media_path(u) from public.stories s, unnest(array[s.media_url, s.poster_url]) u
    union all select public._media_path(u) from public.ads a, unnest(array[a.url, a.poster_url]) u
    union all select public._media_path(u) from public.members m, unnest(array[m.avatar, m.avatar_hd]) u
              where u not like 'data:%'
    union all select public._media_path(s.value #>> '{}') from public.settings s
    union all select public._media_path(x.url) from public.sounds x
  ) x where x.path is not null;
$$;

revoke all on function public.admin_sounds(), public.admin_request_sound(text),
  public.admin_add_sound(text, text, text, text, integer, text), public.admin_hide_sound(uuid, boolean),
  public.admin_delete_sound(uuid), public.sounds_list() from public, anon, authenticated;
grant execute on function public.sounds_list() to anon, authenticated;
grant execute on function public.admin_sounds(), public.admin_request_sound(text),
  public.admin_add_sound(text, text, text, text, integer, text), public.admin_hide_sound(uuid, boolean),
  public.admin_delete_sound(uuid) to authenticated;
-- What comes with the app (public/sounds; who made each one: public/sounds/index.html). Running this again keeps what
-- the admin hid.
insert into public.sounds (builtin, title, artist, category, url, duration_ms, credit) values
  ('tabuk', 'قافلة الصحرا', 'Kevin MacLeod', 'arabic', 'https://rontab.com/sounds/tabuk.m4a', 60000, 'Tabuk – Kevin MacLeod (CC BY 4.0)'),
  ('old-road', 'الطريق القديم', 'Kevin MacLeod', 'arabic', 'https://rontab.com/sounds/old-road.m4a', 60000, 'Old Road – Kevin MacLeod (CC BY 4.0)'),
  ('ibn-al-noor', 'ابن النور', 'Kevin MacLeod', 'arabic', 'https://rontab.com/sounds/ibn-al-noor.m4a', 60000, 'Ibn Al-Noor – Kevin MacLeod (CC BY 4.0)'),
  ('desert-city', 'مدينة الصحرا', 'Kevin MacLeod', 'arabic', 'https://rontab.com/sounds/desert-city.m4a', 60000, 'Desert City – Kevin MacLeod (CC BY 4.0)'),
  ('return-of-the-mummy', 'عودة المومياء', 'Kevin MacLeod', 'arabic', 'https://rontab.com/sounds/return-of-the-mummy.m4a', 60000, 'Return of the Mummy – Kevin MacLeod (CC BY 4.0)'),
  ('curse-of-the-scarab', 'لعنة الجعران', 'Kevin MacLeod', 'arabic', 'https://rontab.com/sounds/curse-of-the-scarab.m4a', 60000, 'Curse of the Scarab – Kevin MacLeod (CC BY 4.0)'),
  ('finding-the-balance', 'توازن شرقي', 'Kevin MacLeod', 'arabic', 'https://rontab.com/sounds/finding-the-balance.m4a', 60000, 'Finding the Balance – Kevin MacLeod (CC BY 4.0)'),
  ('carefree', 'بال رايق', 'Kevin MacLeod', 'music', 'https://rontab.com/sounds/carefree.m4a', 60000, 'Carefree – Kevin MacLeod (CC BY 4.0)'),
  ('monkeys-spinning-monkeys', 'مرح ولعب', 'Kevin MacLeod', 'music', 'https://rontab.com/sounds/monkeys-spinning-monkeys.m4a', 60000, 'Monkeys Spinning Monkeys – Kevin MacLeod (CC BY 4.0)'),
  ('fluffing-a-duck', 'بطة بتتمشى', 'Kevin MacLeod', 'music', 'https://rontab.com/sounds/fluffing-a-duck.m4a', 60000, 'Fluffing a Duck – Kevin MacLeod (CC BY 4.0)'),
  ('sneaky-snitch', 'خطوات حرامي', 'Kevin MacLeod', 'music', 'https://rontab.com/sounds/sneaky-snitch.m4a', 60000, 'Sneaky Snitch – Kevin MacLeod (CC BY 4.0)'),
  ('wallpaper', 'يوم جميل', 'Kevin MacLeod', 'music', 'https://rontab.com/sounds/wallpaper.m4a', 60000, 'Wallpaper – Kevin MacLeod (CC BY 4.0)'),
  ('life-of-riley', 'حياة حلوة', 'Kevin MacLeod', 'music', 'https://rontab.com/sounds/life-of-riley.m4a', 60000, 'Life of Riley – Kevin MacLeod (CC BY 4.0)'),
  ('happy-boy-end-theme', 'نهاية سعيدة', 'Kevin MacLeod', 'music', 'https://rontab.com/sounds/happy-boy-end-theme.m4a', 52100, 'Happy Boy End Theme – Kevin MacLeod (CC BY 4.0)'),
  ('inspired', 'ملهم', 'Kevin MacLeod', 'music', 'https://rontab.com/sounds/inspired.m4a', 60000, 'Inspired – Kevin MacLeod (CC BY 4.0)'),
  ('meditation-impromptu-01', 'تأمل بيانو', 'Kevin MacLeod', 'music', 'https://rontab.com/sounds/meditation-impromptu-01.m4a', 60000, 'Meditation Impromptu 01 – Kevin MacLeod (CC BY 4.0)'),
  ('healing', 'هدوء وراحة', 'Kevin MacLeod', 'music', 'https://rontab.com/sounds/healing.m4a', 60000, 'Healing – Kevin MacLeod (CC BY 4.0)'),
  ('relaxing-piano-music', 'بيانو هادي', 'Kevin MacLeod', 'music', 'https://rontab.com/sounds/relaxing-piano-music.m4a', 60000, 'Relaxing Piano Music – Kevin MacLeod (CC BY 4.0)'),
  ('evening', 'مساء هادي', 'Kevin MacLeod', 'music', 'https://rontab.com/sounds/evening.m4a', 60000, 'Evening – Kevin MacLeod (CC BY 4.0)'),
  ('dreamer', 'أحلام', 'Kevin MacLeod', 'music', 'https://rontab.com/sounds/dreamer.m4a', 60000, 'Dreamer – Kevin MacLeod (CC BY 4.0)'),
  ('touching-moments-two-higher', 'لحظات مؤثرة', 'Kevin MacLeod', 'music', 'https://rontab.com/sounds/touching-moments-two-higher.m4a', 60000, 'Touching Moments Two - Higher – Kevin MacLeod (CC BY 4.0)'),
  ('heartwarming', 'يدفي القلب', 'Kevin MacLeod', 'music', 'https://rontab.com/sounds/heartwarming.m4a', 60000, 'Heartwarming – Kevin MacLeod (CC BY 4.0)'),
  ('thinking-music', 'موسيقى تفكير', 'Kevin MacLeod', 'music', 'https://rontab.com/sounds/thinking-music.m4a', 60000, 'Thinking Music – Kevin MacLeod (CC BY 4.0)'),
  ('morning', 'صباح جديد', 'Kevin MacLeod', 'music', 'https://rontab.com/sounds/morning.m4a', 60000, 'Morning – Kevin MacLeod (CC BY 4.0)'),
  ('bright-wish', 'أمنية حلوة', 'Kevin MacLeod', 'music', 'https://rontab.com/sounds/bright-wish.m4a', 40900, 'Bright Wish – Kevin MacLeod (CC BY 4.0)'),
  ('dream-culture', 'بيانو حالم', 'Kevin MacLeod', 'music', 'https://rontab.com/sounds/dream-culture.m4a', 60000, 'Dream Culture – Kevin MacLeod (CC BY 4.0)'),
  ('canon-in-d-major', 'كانون باخلبيل', 'Kevin MacLeod', 'music', 'https://rontab.com/sounds/canon-in-d-major.m4a', 60000, 'Canon in D Major – Kevin MacLeod (CC BY 4.0)'),
  ('heroic-age', 'أبطال', 'Kevin MacLeod', 'music', 'https://rontab.com/sounds/heroic-age.m4a', 60000, 'Heroic Age – Kevin MacLeod (CC BY 4.0)'),
  ('five-armies', 'معركة', 'Kevin MacLeod', 'music', 'https://rontab.com/sounds/five-armies.m4a', 60000, 'Five Armies – Kevin MacLeod (CC BY 4.0)'),
  ('movement-proposition', 'حماس', 'Kevin MacLeod', 'music', 'https://rontab.com/sounds/movement-proposition.m4a', 60000, 'Movement Proposition – Kevin MacLeod (CC BY 4.0)'),
  ('peaceful-desolation', 'سلام بعد العاصفة', 'Kevin MacLeod', 'music', 'https://rontab.com/sounds/peaceful-desolation.m4a', 60000, 'Peaceful Desolation – Kevin MacLeod (CC BY 4.0)'),
  ('windswept', 'نسيم', 'Kevin MacLeod', 'music', 'https://rontab.com/sounds/windswept.m4a', 60000, 'Windswept – Kevin MacLeod (CC BY 4.0)'),
  ('eternal-hope', 'أمل دايم', 'Kevin MacLeod', 'music', 'https://rontab.com/sounds/eternal-hope.m4a', 60000, 'Eternal Hope – Kevin MacLeod (CC BY 4.0)'),
  ('long-road-ahead', 'طريق طويل', 'Kevin MacLeod', 'music', 'https://rontab.com/sounds/long-road-ahead.m4a', 60000, 'Long Road Ahead – Kevin MacLeod (CC BY 4.0)'),
  ('somewhere-sunny', 'مكان مشمس', 'Kevin MacLeod', 'music', 'https://rontab.com/sounds/somewhere-sunny.m4a', 59000, 'Somewhere Sunny – Kevin MacLeod (CC BY 4.0)'),
  ('cheery-monday', 'يوم الاتنين المبهج', 'Kevin MacLeod', 'music', 'https://rontab.com/sounds/cheery-monday.m4a', 60000, 'Cheery Monday – Kevin MacLeod (CC BY 4.0)'),
  ('at-rest', 'حزن هادي', 'Kevin MacLeod', 'music', 'https://rontab.com/sounds/at-rest.m4a', 60000, 'At Rest – Kevin MacLeod (CC BY 4.0)'),
  ('kalimba-relaxation-music', 'كاليمبا للاسترخاء', 'Kevin MacLeod', 'music', 'https://rontab.com/sounds/kalimba-relaxation-music.m4a', 60000, 'Kalimba Relaxation Music – Kevin MacLeod (CC BY 4.0)'),
  ('frost-waltz', 'فالس التلج', 'Kevin MacLeod', 'music', 'https://rontab.com/sounds/frost-waltz.m4a', 60000, 'Frost Waltz – Kevin MacLeod (CC BY 4.0)'),
  ('river-flute', 'ناي النهر', 'Kevin MacLeod', 'music', 'https://rontab.com/sounds/river-flute.m4a', 60000, 'River Flute – Kevin MacLeod (CC BY 4.0)'),
  ('sunshine', 'شمس وجيتار', 'Kevin MacLeod', 'foreign', 'https://rontab.com/sounds/sunshine.m4a', 60000, 'Sunshine – Kevin MacLeod (CC BY 4.0)'),
  ('funkorama', 'فانك', 'Kevin MacLeod', 'foreign', 'https://rontab.com/sounds/funkorama.m4a', 60000, 'Funkorama – Kevin MacLeod (CC BY 4.0)'),
  ('cool-vibes', 'جاز رايق', 'Kevin MacLeod', 'foreign', 'https://rontab.com/sounds/cool-vibes.m4a', 60000, 'Cool Vibes – Kevin MacLeod (CC BY 4.0)'),
  ('bossa-antigua', 'بوسا نوفا', 'Kevin MacLeod', 'foreign', 'https://rontab.com/sounds/bossa-antigua.m4a', 60000, 'Bossa Antigua – Kevin MacLeod (CC BY 4.0)'),
  ('george-street-shuffle', 'سوينج الشارع', 'Kevin MacLeod', 'foreign', 'https://rontab.com/sounds/george-street-shuffle.m4a', 60000, 'George Street Shuffle – Kevin MacLeod (CC BY 4.0)'),
  ('night-in-venice', 'ليلة في البندقية', 'Kevin MacLeod', 'foreign', 'https://rontab.com/sounds/night-in-venice.m4a', 60000, 'Night in Venice – Kevin MacLeod (CC BY 4.0)'),
  ('airport-lounge', 'صالة المطار', 'Kevin MacLeod', 'foreign', 'https://rontab.com/sounds/airport-lounge.m4a', 60000, 'Airport Lounge – Kevin MacLeod (CC BY 4.0)'),
  ('feelin-good', 'مزاج عالي', 'Kevin MacLeod', 'foreign', 'https://rontab.com/sounds/feelin-good.m4a', 60000, 'Feelin Good – Kevin MacLeod (CC BY 4.0)'),
  ('cipher', 'إلكترونيك سريع', 'Kevin MacLeod', 'foreign', 'https://rontab.com/sounds/cipher.m4a', 60000, 'Cipher – Kevin MacLeod (CC BY 4.0)'),
  ('motherlode', 'روك', 'Kevin MacLeod', 'foreign', 'https://rontab.com/sounds/motherlode.m4a', 60000, 'Motherlode – Kevin MacLeod (CC BY 4.0)')
on conflict (builtin) do update set title = excluded.title, artist = excluded.artist, category = excluded.category,
  url = excluded.url, duration_ms = excluded.duration_ms, credit = excluded.credit;
notify pgrst, 'reload schema';

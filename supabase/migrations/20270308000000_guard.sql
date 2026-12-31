-- Keeping «الرئيسية» and «البث» clean. Re-runnable.
--
-- 1. bad_words: words nobody may write in a post, a comment, a story, or a broadcast (its title,
--    comments, pinned line, question). The admin edits the list («الخواطر» ← «الحماية»).
--      word    as the admin wrote it; «*» at its end = and anything that goes on from there
--      norm    how it is compared: one form of each letter, no marks, no repeated letters
-- 2. Pictures: functions/api/media looks at each one before it is stored, and at stills of a video
--    before it goes up; functions/api/live/look looks at a broadcast every few seconds. What was
--    refused is written in guard_log (who, when, what kind; never the picture itself).
-- 3. A broadcast's closed question stays until its host takes it off: live_poll_remove().
-- 4. A saved piece of a broadcast says what the broadcast had reached by then (posts.live_stats).
--
-- settings.guard_words_on / guard_media_on: 0 turns that half off.

insert into public.settings (key, value) values ('guard_words_on', '1'::jsonb), ('guard_media_on', '1'::jsonb)
on conflict (key) do nothing;

-- 1. Words ----------------------------------------------------------------------
create or replace function public._plain(p_text text)
returns text language sql immutable set search_path = public as $$
  select regexp_replace(regexp_replace(regexp_replace(translate(regexp_replace(lower(coalesce(p_text, '')),
           -- marks above the letters, the long dash inside a word, and characters nobody sees
           '[\u0610-\u061a\u064b-\u065f\u0670\u0640\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]', '', 'g'),
         'أإآٱىةؤئگڤپچ', 'اااايهويكفبج'),
         '[^a-z0-9ء-ي]+', ' ', 'g'), '(.)\1+', '\1', 'g'), '^ | $', '', 'g');
$$;

create table if not exists public.bad_words (
  word       text primary key check (char_length(word) between 2 and 60),
  norm       text not null,
  created_at timestamptz not null default now()
);
alter table public.bad_words enable row level security;
revoke all on public.bad_words from public, anon, authenticated;

-- The first list, once: a word the admin took out does not come back.
insert into public.bad_words (word, norm)
select w, public._plain(w) from (values
  ('كس'), ('كسك'), ('كسها'), ('كس ام*'), ('كس اخت*'), ('كساخت*'), ('كسخت*'), ('اكساس'),
  ('كساس'), ('نيك'), ('انيك*'), ('هنيك*'), ('ينيك*'), ('تنيك*'), ('نيكني'), ('نيكك'),
  ('نيكها'), ('منيوك*'), ('منيكه'), ('اتناك*'), ('يتناك*'), ('بيتناك*'), ('بتتناك*'), ('متناك*'),
  ('تتناك'), ('نياك*'), ('زبي'), ('زبك'), ('زبه'), ('زبري'), ('زبرك'), ('زبره'),
  ('زوبر*'), ('ازبار'), ('طيز*'), ('طياز*'), ('اطياز*'), ('بعبص*'), ('بعبوص*'), ('ابعبص*'),
  ('هبعبص*'), ('شرموط*'), ('شراميط'), ('شرمط*'), ('متشرمط*'), ('قحبه'), ('قحاب'), ('عاهره'),
  ('عاهرات'), ('مومس'), ('لبوه'), ('يا وسخه'), ('ابن الوسخه'), ('ابن وسخه'), ('بنت الوسخه'), ('بنت وسخه'),
  ('ولاد الوسخه'), ('خول'), ('خولات'), ('يا خولاتي'), ('معرص*'), ('عرص'), ('عرصه'), ('عرصات'),
  ('تعريص'), ('ديوث*'), ('يا علق'), ('علوقيه'), ('لوطي'), ('خنيث'), ('احا'), ('احه'),
  ('يا كلب'), ('ابن الكلب'), ('ابن كلب'), ('بنت الكلب'), ('بنت كلب'), ('ولاد الكلب'), ('ولاد كلب'), ('ابن الحرام'),
  ('ابن حرام'), ('ابن الزانيه'), ('بنت الزانيه'), ('ابن الجزمه'), ('يلعن دين*'), ('ينعل دين*'), ('بلعن دين*'), ('بنعل دين*'),
  ('دين امك'), ('دين ام'), ('دين اهلك'), ('يحرق دين*'), ('سكس'), ('سكسي'), ('سكسيه'), ('بورن'),
  ('بورنو'), ('افلام سكس'), ('نودز*'), ('هيجانه'), ('هايجه'), ('kos omak'), ('kosomak'), ('kosomk'),
  ('kosom*'), ('ksomk'), ('ksm'), ('a7a'), ('a7eh'), ('3ars'), ('m3ars*'), ('5awal'),
  ('5wal'), ('khawal'), ('sharmota'), ('sharmoot*'), ('sharmout*'), ('metnak*'), ('neek'), ('nik omak'),
  ('zeby'), ('zoby'), ('tezak'), ('teezak'), ('sex'), ('sexy'), ('porn*'), ('xnxx'),
  ('xvideos'), ('nudes'), ('fuck*'), ('motherfucker'), ('bitch*'), ('pussy'), ('dick'), ('asshole'),
  ('بزاز'), ('بزازك'), ('بزازها'), ('بنيك'), ('بنيكك'), ('بنيكها'), ('كسم'), ('كسمك'),
  ('كسمكم'), ('كسمها'), ('كسمه'), ('كسمهم'), ('كسمين'), ('كسمينك'), ('الخول'), ('العرص'),
  ('الطيز'), ('النيك'), ('كس دين')) as v (w)
 where not exists (select 1 from public.bad_words)
on conflict do nothing;

-- The first forbidden word in a text, or null. Whole words: «كسر» and «خولة» are fine. Longer ones
-- also with و/ف/ب/ل/ال before them. Letters written apart («ك س م») count as one word.
create or replace function public._bad_word(p_text text)
returns text language plpgsql stable security definer set search_path = public as $$
declare
  v_t text := public._plain(p_text);
  v_w text;
begin
  if v_t = '' then
    return null;
  end if;
  select string_agg(case when char_length(x.w) = 1 and x.before = 1 then x.w else ' ' || x.w end, '' order by x.i)
    into v_w
    from (select w, i, char_length(lag(w) over (order by i)) as before
            from regexp_split_to_table(btrim(replace(' ' || v_t || ' ', ' و ', ' ')), ' ') with ordinality as s (w, i)) x;
  v_t := ' ' || v_t || ' ' || v_w || ' ';
  -- LIKE, not a pattern per word: this runs on every comment.
  return (select b.word from public.bad_words b
           cross join unnest(array['', 'و', 'ف', 'ب', 'ل', 'ال', 'وال', 'بال', 'فال', 'لل']) as f (x)
           where b.norm <> ''
             and (f.x = '' or (char_length(b.norm) > 3 and b.norm ~ '^[ء-ي]'))
             and v_t like '% ' || f.x || b.norm || case when b.word like '%*' then '%' else ' %' end
           order by char_length(b.norm) desc, b.word limit 1);
end;
$$;

create or replace function public._clean_words(p_text text)
returns void language plpgsql stable security definer set search_path = public as $$
declare
  v_word text;
begin
  if public._setting_int('guard_words_on', 1) = 0 then
    return;
  end if;
  v_word := public._bad_word(p_text);
  if v_word is not null then
    raise exception 'فيه كلام مش مسموح بيه: «%»، شيله وجرّب تاني', rtrim(v_word, '*');
  end if;
end;
$$;

-- One trigger for every place people write in: its columns are the trigger's arguments.
create or replace function public._guard_words()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_new jsonb := to_jsonb(new);
  v_old jsonb := case when tg_op = 'UPDATE' then to_jsonb(old) else '{}'::jsonb end;
  v_col text;
begin
  foreach v_col in array tg_argv loop
    if v_new -> v_col is distinct from v_old -> v_col then
      perform public._clean_words((select string_agg(x, ' . ') from jsonb_array_elements_text(
        case jsonb_typeof(v_new -> v_col) when 'array' then v_new -> v_col else jsonb_build_array(v_new -> v_col) end) x));
    end if;
  end loop;
  return new;
end;
$$;

do $$
declare
  t text[];
begin
  foreach t slice 1 in array array[
    ['posts', 'body', ''], ['post_comments', 'body', ''], ['stories', 'caption', ''],
    ['live_streams', 'title', 'note'], ['live_comments', 'body', ''], ['live_plans', 'title', ''],
    ['live_polls', 'question', 'options']] loop
    execute format('drop trigger if exists guard_words on public.%I', t[1]);
    execute format('create trigger guard_words before insert or update of %I%s on public.%I for each row execute function public._guard_words(%L%s)',
      t[2], case when t[3] <> '' then format(', %I', t[3]) else '' end, t[1],
      t[2], case when t[3] <> '' then format(', %L', t[3]) else '' end);
  end loop;
end $$;

-- 2. Pictures --------------------------------------------------------------------
create table if not exists public.guard_log (
  id         bigint generated always as identity primary key,
  phone      text references public.members (phone) on delete cascade on update cascade,
  kind       text not null check (kind in ('photo', 'video', 'live')),
  created_at timestamptz not null default now()
);
create index if not exists guard_log_at_idx on public.guard_log (created_at desc);
create index if not exists guard_log_phone_idx on public.guard_log (phone);
alter table public.guard_log enable row level security;
revoke all on public.guard_log from public, anon, authenticated;

alter table public.ad_upload_tickets add column if not exists refused_at timestamptz;
alter table public.ad_upload_tickets add column if not exists looks integer not null default 0;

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
  if coalesce(p_mime, '') !~ '^(image|video)/[a-z0-9.+-]+$' then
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

-- The upload endpoint asks before it looks: 'look' (three times at most for one path), 'off' (the
-- admin turned it off), or 'no' (not a fresh path).
create or replace function public.media_look(p_path text)
returns text language plpgsql volatile security definer set search_path = public as $$
begin
  if public._setting_int('guard_media_on', 1) = 0 then
    return 'off';
  end if;
  update public.ad_upload_tickets set looks = looks + 1
   where path = p_path and uploaded_at is null and refused_at is null and looks < 3
     and created_at > now() - interval '1 hour';
  return case when found then 'look' else 'no' end;
end;
$$;

-- It said no: the path is of no use any more, and the admin can see who tried.
create or replace function public.media_refused(p_path text)
returns void language plpgsql volatile security definer set search_path = public as $$
declare
  v_t public.ad_upload_tickets;
begin
  update public.ad_upload_tickets set refused_at = now()
   where path = p_path and refused_at is null and created_at > now() - interval '1 hour' returning * into v_t;
  if v_t.path is not null then
    insert into public.guard_log (phone, kind)
    values ((select m.phone from public.members m where m.phone = v_t.phone),
            case when v_t.path ~ '\.(jpe?g|png|webp|gif)$' then 'photo' else 'video' end);
  end if;
end;
$$;

-- A broadcast: one still every few seconds. Two bad ones in a row stop it.
alter table public.live_streams add column if not exists bad_looks integer not null default 0;
alter table public.live_tickets drop constraint if exists live_tickets_kind_check;
alter table public.live_tickets add constraint live_tickets_kind_check
  check (kind in ('host', 'watch', 'close', 'speak', 'hear', 'look'));

create or replace function public.live_look_ticket(p_phone text, p_stream uuid)
returns uuid language plpgsql volatile security definer set search_path = public as $$
begin
  perform public._live_me(p_phone);
  if public._setting_int('guard_media_on', 1) = 0
     or not exists (select 1 from public.live_streams where id = p_stream and host = p_phone and status = 'live')
     -- No more than one every five seconds.
     or exists (select 1 from public.live_tickets where stream_id = p_stream and kind = 'look'
                   and expires_at > now() + interval '56 seconds') then
    return null;
  end if;
  return public._live_ticket('look', p_stream);
end;
$$;

create or replace function public.live_looked(p_ticket uuid, p_bad boolean)
returns text language plpgsql volatile security definer set search_path = public as $$
declare
  v_t public.live_tickets;
  v_s public.live_streams;
begin
  delete from public.live_tickets where id = p_ticket and kind = 'look' and used_at > now() - interval '1 minute'
  returning * into v_t;
  if v_t.id is null then
    raise exception 'إذن البث انتهى، جرّب تاني';
  end if;
  update public.live_streams set bad_looks = case when p_bad then bad_looks + 1 else 0 end
   where id = v_t.stream_id and status = 'live' returning * into v_s;
  if v_s.id is null or not coalesce(p_bad, false) then
    return 'ok';
  end if;
  if v_s.bad_looks < 2 then
    return 'warn';
  end if;
  update public.live_streams set status = 'ended', ended_at = now(), ended_by = 'admin' where id = v_s.id;
  insert into public.guard_log (phone, kind) values (v_s.host, 'live');
  insert into public.admin_notifications (title, body)
  select '🛡️ بث اتوقف تلقائي', 'بث ' || m.name || ' اتوقف لأن الصورة فيها محتوى مش لائق. راجعه من الإدارة ← الخواطر ← الحماية.'
    from public.members m where m.phone = v_s.host;
  return 'stop';
end;
$$;

-- The admin's page -----------------------------------------------------------------
create or replace function public.admin_guard()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then
    raise exception 'لا تملك صلاحية تنفيذ هذه العملية';
  end if;
  return jsonb_build_object(
    'words_on', public._setting_int('guard_words_on', 1) <> 0,
    'media_on', public._setting_int('guard_media_on', 1) <> 0,
    'words', (select coalesce(jsonb_agg(b.word order by b.word), '[]'::jsonb) from public.bad_words b),
    'refused', (select coalesce(jsonb_agg(jsonb_build_object('id', g.id, 'kind', g.kind, 'at', g.created_at,
                         'name', coalesce(m.name, ''), 'phone', coalesce(g.phone, '')) order by g.id desc), '[]'::jsonb)
                  from (select * from public.guard_log order by id desc limit 50) g
                  left join public.members m on m.phone = g.phone));
end;
$$;

-- One word or many: a line or a comma between them. Answers how many are new.
create or replace function public.admin_bad_words_add(p_words text)
returns integer language plpgsql volatile security definer set search_path = public as $$
declare
  v_n integer;
begin
  if not public.is_admin() then
    raise exception 'لا تملك صلاحية تنفيذ هذه العملية';
  end if;
  insert into public.bad_words (word, norm)
  select w, public._plain(w)
    from (select distinct regexp_replace(btrim(x), '\s+', ' ', 'g') as w
            from regexp_split_to_table(left(coalesce(p_words, ''), 5000), '[\n,،]+') x) s
   where char_length(w) between 2 and 60 and char_length(public._plain(w)) >= 2
  on conflict do nothing;
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;

create or replace function public.admin_bad_word_remove(p_word text)
returns void language plpgsql volatile security definer set search_path = public as $$
begin
  if not public.is_admin() then
    raise exception 'لا تملك صلاحية تنفيذ هذه العملية';
  end if;
  delete from public.bad_words where word = p_word;
end;
$$;

-- «جرّب جملة»: the word that would stop it, or null.
create or replace function public.admin_bad_word_try(p_text text)
returns text language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then
    raise exception 'لا تملك صلاحية تنفيذ هذه العملية';
  end if;
  return public._bad_word(left(p_text, 1000));
end;
$$;

-- 3. The question of a broadcast ------------------------------------------------------
alter table public.live_polls add column if not exists removed_at timestamptz;

create or replace function public._live_extra(p_s public.live_streams, p_me text)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'coupon_left', case when p_s.coupon_until > now()
                        then ceil(extract(epoch from p_s.coupon_until - now()))::integer end,
    -- Reached: it says so for a minute.
    'goal', case when p_s.goal_n is null or p_s.goal_at < now() - interval '1 minute' then null else jsonb_build_object(
              'n', p_s.goal_n, 'done', p_s.goal_at is not null,
              'now', case when p_s.goal_at is not null then p_s.goal_n
                          else least(p_s.goal_n, greatest(0, public._live_taps(p_s.id) - p_s.goal_base)) end,
              'title', coalesce((select c.title from public.coupons c where c.id = p_s.goal_coupon), '')) end,
    -- A closed one keeps its result until the host takes it off (each screen may put it aside).
    'poll', (select jsonb_build_object('id', p.id, 'question', p.question, 'options', to_jsonb(p.options),
                      'open', p.closed_at is null,
                      'mine', (select v.choice from public.live_poll_votes v where v.poll_id = p.id and v.phone = p_me),
                      'votes', (select jsonb_agg((select count(*) from public.live_poll_votes v
                                                   where v.poll_id = p.id and v.choice = g.i) order by g.i)
                                  from generate_series(1, cardinality(p.options)) as g (i)))
               from (select * from public.live_polls x where x.stream_id = p_s.id
                      order by x.created_at desc limit 1) p
              where p.removed_at is null),
    'again', p_s.host = p_me and public._live_again_from(p_s) is not null,
    'second', p_s.again_at is not null and exists (select 1 from public.draw_rounds r
                where r.reward_id = p_s.reward_id and r.status <> 'cancelled' and r.created_at >= p_s.again_at),
    'sold', case when p_s.host = p_me then
              (select count(*) from public.coupon_redemptions r where r.stream_id = p_s.id and not r.gift) else 0 end,
    'gifted', p_s.gifted_at is not null);
$$;

create or replace function public.live_poll_remove(p_phone text, p_stream uuid)
returns void language plpgsql volatile security definer set search_path = public as $$
begin
  perform public._live_me(p_phone);
  if not exists (select 1 from public.live_streams where id = p_stream and host = p_phone) then
    raise exception 'البث ده مش بتاعك';
  end if;
  update public.live_polls set closed_at = coalesce(closed_at, now()), removed_at = now()
   where stream_id = p_stream and removed_at is null;
end;
$$;

-- 4. What a broadcast had reached when each saved piece of it was posted ----------------------
-- Kept apart from the post's own numbers: one viewer may tap a hundred hearts.
create table if not exists public.live_shares (
  stream_id  uuid not null references public.live_streams (id) on delete cascade,
  phone      text not null references public.members (phone) on delete cascade on update cascade,
  created_at timestamptz not null default now(),
  primary key (stream_id, phone)
);
create index if not exists live_shares_phone_idx on public.live_shares (phone);
alter table public.live_shares enable row level security;
revoke all on public.live_shares from public, anon, authenticated;

create or replace function public.live_shared(p_phone text, p_stream uuid)
returns void language plpgsql volatile security definer set search_path = public as $$
begin
  perform public._live_me(p_phone);
  insert into public.live_shares (stream_id, phone)
  select s.id, p_phone from public.live_streams s
   where s.id = p_stream and s.status = 'live' and public._live_visible(p_phone, s.host)
  on conflict do nothing;
end;
$$;

alter table public.posts add column if not exists live_stats jsonb;

create or replace function public._live_stats(p_stream uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('stream', p_stream, 'at', now(),
    'viewers', (select count(*) from public.live_viewers v where v.stream_id = p_stream),
    'taps', public._live_taps(p_stream),
    'comments', (select count(*) from public.live_comments c where c.stream_id = p_stream and c.hidden_at is null),
    'shares', (select count(*) from public.live_shares x where x.stream_id = p_stream));
$$;

create or replace function public.live_clip(
  p_phone text, p_stream uuid, p_url text, p_w integer, p_h integer, p_poster text default null)
returns uuid language plpgsql volatile security definer set search_path = public as $$
declare
  v_s      public.live_streams;
  v_poster text := btrim(coalesce(p_poster, ''));
  v_post   uuid;
begin
  perform public._live_me(p_phone);
  if coalesce(p_url, '') !~ '\.(mp4|webm)$' or not public._story_media_ok(p_phone, p_url) then
    raise exception 'الملف ماوصلش، ارفعه تاني';
  end if;
  if coalesce(p_w, 0) not between 1 and 8000 or coalesce(p_h, 0) not between 1 and 8000 then
    raise exception 'الفيديو مش سليم';
  end if;
  if v_poster !~ '\.(jpg|jpeg|png|webp)$' or not public._story_media_ok(p_phone, v_poster) then
    v_poster := '';
  end if;
  -- The row lock makes a repeated call wait, then find the post the first one made.
  select * into v_s from public.live_streams where id = p_stream and host = p_phone for update;
  if v_s.id is null or v_s.started_at is null or v_s.ended_by = 'admin'
     or v_s.ended_at < now() - interval '1 hour' then
    raise exception 'البث ده مابيتحفظش منه مقاطع';
  end if;
  select p.id into v_post from public.posts p where p.author = p_phone and p.reel_url = p_url limit 1;
  if v_post is not null then
    return v_post;
  end if;
  if v_s.clips >= 15 then
    raise exception 'وصلت لأقصى عدد مقاطع من بث واحد';
  end if;
  update public.live_streams set clips = clips + 1 where id = p_stream;
  insert into public.posts (author, body, visibility, image_url, image_w, image_h, reel_url, reel_type, reel_poster,
                            live_stats)
  values (p_phone,
          case when v_s.title = '' then 'مقطع من البث المباشر' else 'من البث المباشر: ' || v_s.title end
            || case when v_s.clips > 0 then ' (' || (v_s.clips + 1) || ')' else '' end,
          'public', v_poster, p_w, p_h, p_url, 'video', v_poster, public._live_stats(p_stream))
  returning id into v_post;
  return v_post;
end;
$$;

create or replace function public._post_card(p_me text, p public.posts)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'id', p.id, 'body', p.body, 'bg', p.bg, 'mood', p.mood, 'visibility', p.visibility,
    'image', p.image_url, 'image_w', p.image_w, 'image_h', p.image_h,
    'reel', case when p.reel_url <> '' then jsonb_build_object(
              'url', p.reel_url, 'type', p.reel_type, 'poster', p.reel_poster) end,
    'views', p.views,
    'live', p.live_stats,
    'shares', (select count(*) from public.post_shares s where s.post_id = p.id),
    'created_at', p.created_at, 'edited', p.edited_at is not null, 'mine', p.author = p_me,
    'hidden', p.hidden_at is not null,
    'goes_at', case when p.author = p_me then public._post_goes_at(p) end,
    'question', (select q.body from public.daily_questions q where q.id = p.question_id),
    'author', public._member_card(p_me, p.author)
              || jsonb_build_object('advertiser', exists (select 1 from public.ads a
                                                           where a.owner_phone = p.author)),
    'likes', (select count(*) from public.post_reactions r where r.post_id = p.id and r.kind = 'like'),
    'loves', (select count(*) from public.post_reactions r where r.post_id = p.id and r.kind = 'love'),
    'reads', (select count(*) from public.post_reads r where r.post_id = p.id),
    'comments', (select count(*) from public.post_comments c
                  where c.post_id = p.id and c.hidden_at is null
                    and public._comment_seen(p_me, c, p.author)
                    and not exists (select 1 from public.member_blocks b
                                     where (b.blocker = c.author and b.blocked = p_me)
                                        or (b.blocker = p_me and b.blocked = c.author))),
    'my_reaction', (select r.kind from public.post_reactions r where r.post_id = p.id and r.phone = p_me limit 1),
    'reaction_counts', coalesce((select jsonb_object_agg(x.kind, x.n) from (
                          select r.kind, count(*) as n from public.post_reactions r
                           where r.post_id = p.id group by r.kind) x), '{}'::jsonb),
    'liked', exists (select 1 from public.post_reactions r where r.post_id = p.id and r.phone = p_me and r.kind = 'like'),
    'loved', exists (select 1 from public.post_reactions r where r.post_id = p.id and r.phone = p_me and r.kind = 'love'),
    'read', exists (select 1 from public.post_reads r where r.post_id = p.id and r.phone = p_me),
    'reactors_count', (select count(distinct r.phone) from public.post_reactions r where r.post_id = p.id),
    'reactors', coalesce((select jsonb_agg(x.name) from (
                   select array_to_string((regexp_split_to_array(trim(m.name), '\s+'))[1:2], ' ') as name
                     from public.post_reactions r join public.members m on m.phone = r.phone
                    where r.post_id = p.id and r.phone <> p_me
                    group by m.phone, m.name
                    order by max(r.created_at) desc limit 2) x), '[]'::jsonb),
    'top_comment', (select jsonb_build_object(
                       'id', c.id, 'body', c.body,
                       'author', array_to_string((regexp_split_to_array(trim(m.name), '\s+'))[1:2], ' '),
                       'author_id', m.id, 'avatar', coalesce(m.avatar, ''))
                      from public.post_comments c join public.members m on m.phone = c.author
                     where c.post_id = p.id and c.parent_id is null and c.hidden_at is null
                       and not exists (select 1 from public.member_blocks b
                                        where (b.blocker = c.author and b.blocked = p_me)
                                           or (b.blocker = p_me and b.blocked = c.author))
                     order by (select count(*) from public.comment_likes l where l.comment_id = c.id) desc,
                              c.created_at
                     limit 1));
$$;

-- The pieces already posted: the broadcast each came from, with its last numbers.
update public.posts p
   set live_stats = public._live_stats(s.id) || jsonb_build_object('at', p.created_at,
         'comments', (select count(*) from public.live_comments c
                       where c.stream_id = s.id and c.hidden_at is null and c.created_at <= p.created_at))
  from public.live_streams s
 where p.live_stats is null and p.reel_type = 'video' and s.host = p.author
   and (p.body like 'من البث المباشر: %' or p.body like 'مقطع من البث المباشر%')
   and s.id = (select x.id from public.live_streams x
                where x.host = p.author and x.started_at < p.created_at
                order by x.started_at desc limit 1)
   and p.created_at < coalesce(s.ended_at, now()) + interval '1 hour';

-- What people wrote during it, up to the moment the piece was posted (the last 200).
create or replace function public.live_clip_comments(p_phone text, p_post uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_p public.posts;
begin
  if p_phone is null then
    raise exception 'انتهت الجلسة، سجّل الدخول مرة أخرى' using errcode = '28000';
  end if;
  perform public._require_me(p_phone);
  v_p := public._visible_post(p_phone, p_post);
  return coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'member', m.id, 'body', c.body,
                       'name', public._short_name(c.phone),
                       -- Not a whole picture inside the answer.
                       'avatar', case when m.avatar like 'http%' then m.avatar else '' end) order by c.id)
    from (select * from public.live_comments x
           where x.stream_id = (v_p.live_stats ->> 'stream')::uuid and x.hidden_at is null
             and x.created_at <= (v_p.live_stats ->> 'at')::timestamptz
             and not exists (select 1 from public.member_blocks b
                              where (b.blocker = x.phone and b.blocked = p_phone)
                                 or (b.blocker = p_phone and b.blocked = x.phone))
           order by x.id desc limit 200) c
    join public.members m on m.phone = c.phone), '[]'::jsonb);
end;
$$;

revoke all on function public._plain(text), public._bad_word(text), public._clean_words(text), public._guard_words(),
  public.media_look(text), public.media_refused(text), public.live_look_ticket(text, uuid),
  public.live_looked(uuid, boolean), public.admin_guard(), public.admin_bad_words_add(text),
  public.admin_bad_word_remove(text), public.admin_bad_word_try(text), public.live_poll_remove(text, uuid),
  public.live_shared(text, uuid), public._live_stats(uuid), public.live_clip_comments(text, uuid)
  from public, anon, authenticated;
grant execute on function public.media_look(text), public.media_refused(text),
  public.live_look_ticket(text, uuid), public.live_looked(uuid, boolean), public.live_poll_remove(text, uuid),
  public.live_shared(text, uuid), public.live_clip_comments(text, uuid)
  to anon, authenticated;
grant execute on function public.admin_guard(), public.admin_bad_words_add(text), public.admin_bad_word_remove(text),
  public.admin_bad_word_try(text) to authenticated;
notify pgrst, 'reload schema';

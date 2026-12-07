-- =====================================================================
-- Migration 28: indexes for the «ميلادي» queries.
--   birthday_stats() groups members by day and month (all of them, and per governorate);
--   admin_birthday_stats() and the daily job read presence_days by day; the evening reminder
--   looks only at members who switched it on. Re-runnable; nothing is renamed or removed.
-- =====================================================================

create index if not exists members_birthday_idx
  on public.members (birth_month, birth_day) where birth_month is not null;

create index if not exists members_governorate_birthday_idx
  on public.members (governorate, birth_month, birth_day) where birth_month is not null;

create index if not exists presence_days_counted_day_idx
  on public.presence_days (day) where counted;

create index if not exists members_presence_reminder_idx
  on public.members (phone) where presence_reminder;

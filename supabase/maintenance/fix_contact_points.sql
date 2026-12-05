-- =====================================================================
-- One-off correction (NOT a migration): points paid for new numbers above the daily cap.
-- Run migration 21 first (20261220000000_contact_points_cap.sql).
--
--   1. Run STEP 1 and read the list. It changes nothing.
--   2. If it looks right, run STEP 2 once (it deducts and cannot go below 0).
--
-- Only past days count (before today, Cairo time). The excess of a day =
--   numbers added that day x points_per_contact (today's setting) - the cap for that day.
-- A member who already spent the points ends at 0, not below.
-- =====================================================================

-- STEP 1: who was over, and by how much (dry run)
select m.phone, m.name, m.points as balance,
       sum(a.added * greatest(0, public._setting_int('points_per_contact', 1)) - a.awarded) as excess,
       count(*) as days_over,
       sum(a.added) as numbers_sent
  from public.contact_awards a
  join public.members m on m.phone = a.sender_phone
 where a.day < public._cairo_today()
   and a.added * greatest(0, public._setting_int('points_per_contact', 1)) > a.awarded
 group by m.phone, m.name, m.points
 order by excess desc;

-- STEP 2: deduct the excess (run once, after reading STEP 1)
-- update public.members m
--    set points = greatest(0, m.points - x.excess)
--   from (select a.sender_phone,
--                sum(a.added * greatest(0, public._setting_int('points_per_contact', 1)) - a.awarded) as excess
--           from public.contact_awards a
--          where a.day < public._cairo_today()
--            and a.added * greatest(0, public._setting_int('points_per_contact', 1)) > a.awarded
--          group by a.sender_phone) x
--  where m.phone = x.sender_phone;

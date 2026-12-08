import { z } from 'zod';
import { call } from './call';
import { getSupabase } from './client';
import { isMissingRpc } from './errors';
import { getDeviceId } from '@/lib/device';

// «ميلادي» phase 1: the birthday is written once; presence minutes are counted on the server.

const mineSchema = z.object({
  enabled: z.boolean().default(true),
  set: z.boolean(),
  day: z.coerce.number().nullable().default(null),
  month: z.coerce.number().nullable().default(null),
  year: z.coerce.number().nullable().default(null),
  days_left: z.coerce.number().nullable().default(null),
  seconds: z.coerce.number().default(0),
  required: z.coerce.number().default(1800),
  counted: z.boolean().default(false),
  streak: z.coerce.number().default(0),
  total_days: z.coerce.number().default(0),
  gift_claimed: z.boolean().default(false),
  share_birthday: z.boolean().default(false),
  reminder: z.boolean().default(false),
  week: z
    .array(z.object({ day: z.string(), counted: z.boolean(), frozen: z.boolean().default(false) }))
    .default([]),
  month_days: z.coerce.number().default(0),
  challenge_target: z.coerce.number().default(20),
  challenge_done: z.boolean().default(false),
  challenge_months: z.coerce.number().default(0),
  freeze_available: z.boolean().default(true),
  wish: z.string().default(''),
  show_badge: z.boolean().default(false),
  born_today: z.coerce.number().nullable().default(null),
  cheers_today: z.coerce.number().default(0),
  cheered: z.boolean().default(false),
});
export type MyBirthday = z.infer<typeof mineSchema>;

export async function getMyBirthday(phone: string): Promise<MyBirthday> {
  return mineSchema.parse(await call(getSupabase().rpc('my_birthday', { p_phone: phone })));
}

export async function setMyBirthday(
  phone: string,
  day: number,
  month: number,
  year: number | null,
): Promise<{ awarded: number; points: number }> {
  const args = { p_phone: phone, p_day: day, p_month: month, ...(year ? { p_year: year } : {}) };
  return z
    .object({ awarded: z.coerce.number(), points: z.coerce.number() })
    .parse(await call(getSupabase().rpc('set_my_birthday', args)));
}

const pingSchema = z.object({
  ok: z.boolean(),
  reason: z.string().optional(),
  seconds: z.coerce.number().optional(),
  required: z.coerce.number().optional(),
  counted: z.boolean().optional(),
  newly: z.boolean().optional(),
  streak: z.coerce.number().optional(),
  awarded: z.coerce.number().optional(),
});
export type PresencePing = z.infer<typeof pingSchema>;

/** Sends the seconds the member was really using the app since the last ping. */
export async function pingPresence(phone: string, seconds: number): Promise<PresencePing> {
  return pingSchema.parse(
    await call(
      getSupabase().rpc('presence_ping', {
        p_phone: phone,
        p_seconds: seconds,
        p_device: getDeviceId(),
      }),
    ),
  );
}

const dateCountSchema = z.object({
  day: z.coerce.number(),
  month: z.coerce.number(),
  count: z.coerce.number(),
});
const statsSchema = z.object({
  registered: z.coerce.number(),
  counted_today: z.coerce.number().nullable().default(null),
  my_date_count: z.coerce.number().nullable().default(null),
  top_dates: z.array(dateCountSchema).default([]),
  governorate_top: z.array(dateCountSchema).default([]),
});
export type BirthdayStats = z.infer<typeof statsSchema>;

/** Whole groups only, and none under 10 people (the server never sends them). */
export async function getBirthdayStats(phone: string): Promise<BirthdayStats> {
  return statsSchema.parse(await call(getSupabase().rpc('birthday_stats', { p_phone: phone })));
}

const giftSchema = z.object({
  claimed: z.boolean(),
  reason: z.string().optional(),
  awarded: z.coerce.number().optional(),
  points: z.coerce.number().optional(),
});

/** The birthday gift of points (the server checks the day, the week of waiting and once a year). */
export async function claimBirthdayGift(phone: string) {
  return giftSchema.parse(await call(getSupabase().rpc('claim_birthday_gift', { p_phone: phone })));
}

export async function setBirthdayPrefs(
  phone: string,
  prefs: { share?: boolean; reminder?: boolean; badge?: boolean },
): Promise<void> {
  const args = {
    p_phone: phone,
    ...(prefs.share === undefined ? {} : { p_share: prefs.share }),
    ...(prefs.reminder === undefined ? {} : { p_reminder: prefs.reminder }),
  };
  try {
    await call(
      getSupabase().rpc('set_birthday_prefs_v2', {
        ...args,
        ...(prefs.badge === undefined ? {} : { p_badge: prefs.badge }),
      }),
    );
  } catch (e) {
    if (!isMissingRpc(e) || prefs.badge !== undefined) throw e;
    await call(getSupabase().rpc('set_birthday_prefs', args));
  }
}

/** «كل سنة وإنتو طيبين» to everyone born today: one tap a day, a shared counter, no messages. */
export async function cheerBirthdays(phone: string): Promise<number> {
  return z
    .object({ cheers: z.coerce.number() })
    .parse(await call(getSupabase().rpc('cheer_birthdays', { p_phone: phone }))).cheers;
}

/** A short wish (80 characters, no phone numbers); empty removes it. */
export async function setBirthdayWish(phone: string, wish: string): Promise<string> {
  return z
    .object({ wish: z.string() })
    .parse(await call(getSupabase().rpc('set_birthday_wish', { p_phone: phone, p_wish: wish })))
    .wish;
}

const boardSchema = z.object({
  scope: z.enum(['governorate', 'country']).default('governorate'),
  governorate: z.string(),
  top: z.array(
    z.object({
      rank: z.coerce.number(),
      days: z.coerce.number(),
      name: z.string(),
      governorate: z.string().default(''),
      avatar: z.string().default(''),
      me: z.boolean(),
      birthday: z.boolean().default(false),
      id: z.string().optional(),
      following: z.boolean().default(false),
    }),
  ),
  me: z.object({ rank: z.coerce.number(), days: z.coerce.number() }).nullable(),
});
export type PresenceBoard = z.infer<typeof boardSchema>;
export type BoardScope = PresenceBoard['scope'];

/** Most committed members this month: my governorate or all of Egypt (v1 on older databases). */
export async function getPresenceBoard(phone: string, scope: BoardScope): Promise<PresenceBoard> {
  try {
    return boardSchema.parse(
      await call(getSupabase().rpc('presence_leaderboard_v2', { p_phone: phone, p_scope: scope })),
    );
  } catch (e) {
    if (!isMissingRpc(e)) throw e;
    return boardSchema.parse(
      await call(getSupabase().rpc('presence_leaderboard', { p_phone: phone })),
    );
  }
}

const friendsSchema = z.array(
  z.object({
    name: z.string(),
    phone: z.string(),
    day: z.coerce.number(),
    month: z.coerce.number(),
    days_left: z.coerce.number(),
  }),
);
export type FriendBirthday = z.infer<typeof friendsSchema>[number];

/** Members of my tree who chose to show their day and month, within the next 14 days. */
export async function getFriendsBirthdays(phone: string): Promise<FriendBirthday[]> {
  return friendsSchema.parse(
    (await call(getSupabase().rpc('friends_birthdays', { p_phone: phone }))) ?? [],
  );
}

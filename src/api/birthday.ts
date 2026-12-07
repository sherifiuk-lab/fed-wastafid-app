import { z } from 'zod';
import { call } from './call';
import { getSupabase } from './client';
import { getDeviceId } from '@/lib/device';

// «ميلادي» phase 1: the birthday is written once; presence minutes are counted on the server.

const mineSchema = z.object({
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

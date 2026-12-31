import { z } from 'zod';
import { call } from './call';
import { getSupabase } from './client';

/** The journey's tasks, in their order. (Not from `day.ts`: an admin file shares nothing.) */
export const STEP_KEYS = ['follow', 'post', 'comment', 'story', 'draw', 'invite'] as const;

const statsSchema = z.object({
  weeks: z.array(
    z.object({
      from: z.string(),
      to: z.string(),
      members: z.coerce.number(),
      next_of: z.coerce.number(),
      next_day: z.coerce.number(),
      later_of: z.coerce.number(),
      later: z.coerce.number(),
    }),
  ),
  members: z.coerce.number(),
  push: z.coerce.number(),
  started: z.coerce.number(),
  finished: z.coerce.number(),
  active: z.coerce.number(),
  steps: z.record(z.enum(STEP_KEYS), z.coerce.number()),
});
export type ReturnStats = z.infer<typeof statsSchema>;

export async function getReturnStats(): Promise<ReturnStats> {
  return statsSchema.parse(await call(getSupabase().rpc('admin_return_stats')));
}

/** Setting → what it is when never set. */
export const DAY_SETTINGS = {
  journey_on: 1,
  daily_tip_on: 1,
  push_digest_on: 1,
  push_away_on: 1,
  push_digest_hour: 19,
  push_daily_max: 3,
  streak_bonus: 5,
  journey_days: 10,
  journey_follow: 5,
  journey_post: 1,
  journey_comment: 3,
  journey_story: 1,
  journey_draw: 1,
  journey_invite: 1,
} as const;
export type DaySettings = Record<keyof typeof DAY_SETTINGS, number>;

export async function getDaySettings(): Promise<DaySettings> {
  const keys = Object.keys(DAY_SETTINGS) as (keyof DaySettings)[];
  const rows = await call(getSupabase().from('settings').select('key, value').in('key', keys));
  const out: DaySettings = { ...DAY_SETTINGS };
  for (const k of keys) {
    const n = Number(rows?.find((r) => r.key === k)?.value ?? NaN);
    if (Number.isFinite(n)) out[k] = n;
  }
  return out;
}

export async function saveDaySettings(v: DaySettings): Promise<void> {
  const rows = Object.entries(v).map(([key, value]) => ({ key, value }));
  await call(getSupabase().from('settings').upsert(rows, { onConflict: 'key' }));
}

const pushSchema = z.object({
  android: z.coerce.number(),
  web: z.coerce.number(),
  ios: z.coerce.number(),
  /** Browsers and iPhones can be asked: their sending key was made. */
  key: z.boolean(),
  week: z.object({
    digest: z.coerce.number(),
    digest_opened: z.coerce.number(),
    away: z.coerce.number(),
    away_opened: z.coerce.number(),
  }),
});
export type PushStats = z.infer<typeof pushSchema>;

export async function getPushStats(): Promise<PushStats> {
  return pushSchema.parse(await call(getSupabase().rpc('admin_push_stats')));
}

/** The public half only; the secret one goes from the screen to the server's secrets. */
export async function saveWebPushKey(publicKey: string): Promise<void> {
  await call(
    getSupabase()
      .from('settings')
      .upsert([{ key: 'web_push_key', value: publicKey }], { onConflict: 'key' }),
  );
}

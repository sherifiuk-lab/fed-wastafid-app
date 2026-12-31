import { z } from 'zod';
import { call } from './call';
import { getSupabase } from './client';

export const STEP_KEYS = ['follow', 'post', 'comment', 'story', 'draw', 'invite'] as const;
export type StepKey = (typeof STEP_KEYS)[number];

const tipSchema = z.object({
  kind: z.enum(['reply', 'draw', 'story']),
  done: z.boolean(),
  /** The post to reply to. */
  id: z.string().optional(),
  /** Its author, or the draw's name. */
  name: z.string().optional(),
  /** Points missing for the draw (0: enough). */
  short: z.coerce.number().optional(),
});
export type DayTip = z.infer<typeof tipSchema>;

const daySchema = z.discriminatedUnion('mode', [
  z.object({ mode: z.literal('off') }),
  z.object({
    mode: z.literal('journey'),
    total: z.coerce.number(),
    fruits: z.coerce.number(),
    steps: z.array(
      z.object({
        key: z.enum(STEP_KEYS),
        need: z.coerce.number(),
        n: z.coerce.number(),
        done: z.boolean(),
      }),
    ),
    /** The task for today's fruit; null: today is done. */
    today: z.enum(STEP_KEYS).nullable(),
    gift_ready: z.boolean(),
    /** 0: the seven days in a row already paid it. */
    gift: z.coerce.number(),
    days_left: z.coerce.number(),
  }),
  z.object({
    mode: z.literal('week'),
    total: z.coerce.number(),
    fruits: z.coerce.number(),
    gift: z.coerce.number(),
    tip: tipSchema.nullable(),
  }),
]);
export type MyDay = z.infer<typeof daySchema>;
export type Journey = Extract<MyDay, { mode: 'journey' }>;

/** The day's line on «الرئيسية»: the first-week journey, or the week's tree and one suggestion. */
export async function getMyDay(phone: string): Promise<MyDay> {
  return daySchema.parse(await call(getSupabase().rpc('my_day', { p_phone: phone })));
}

export async function takeJourneyGift(phone: string): Promise<number> {
  return z
    .object({ awarded: z.coerce.number() })
    .parse(await call(getSupabase().rpc('journey_gift', { p_phone: phone }))).awarded;
}

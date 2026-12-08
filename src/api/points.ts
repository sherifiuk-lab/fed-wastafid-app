import { z } from 'zod';
import { call } from './call';
import { getSupabase } from './client';

const ledgerSchema = z.object({
  balance: z.coerce.number(),
  month_in: z.coerce.number(),
  month_out: z.coerce.number(),
  by_reason: z.array(z.object({ reason: z.string(), points: z.coerce.number() })).default([]),
  opening: z.object({ balance: z.coerce.number(), at: z.string() }).nullable().default(null),
  items: z.array(
    z.object({
      id: z.coerce.number(),
      delta: z.coerce.number(),
      balance: z.coerce.number(),
      reason: z.string(),
      at: z.string(),
    }),
  ),
});
export type PointsLedger = z.infer<typeof ledgerSchema>;
export type LedgerItem = PointsLedger['items'][number];

export const LEDGER_PAGE = 30;

/** «نقاطي»: this month's totals and the history, newest first. */
export async function getPointsLedger(phone: string, before?: number): Promise<PointsLedger> {
  return ledgerSchema.parse(
    await call(
      getSupabase().rpc('my_points_ledger', {
        p_phone: phone,
        p_limit: LEDGER_PAGE,
        ...(before ? { p_before: before } : {}),
      }),
    ),
  );
}

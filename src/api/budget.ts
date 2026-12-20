import { z } from 'zod';
import { call } from './call';
import { getSupabase } from './client';

const n = z.coerce.number();

const boardSchema = z.object({
  enabled: z.boolean(),
  /** First day of the month, «2026-12-01». */
  month: z.string(),
  /** All amounts in piasters. The month's own budget, and what last month left over. */
  base: n,
  carried_in: n,
  budget: n,
  converted: n,
  /** Of what was converted this month: paid out, waiting for review, still in wallets. */
  paid: n,
  pending: n,
  wallet: n,
  left: n,
  paid_members: n,
  pending_members: n,
  wallet_members: n,
  day: n,
  days: n,
  today_share: n,
  from_yesterday: n,
  today_left: n,
  converted_today: n,
  /** Next month's own budget, before what this month leaves over. */
  next_base: n,
  recent: z.array(
    z.object({
      name: z.string(),
      method: z.enum(['vodafone', 'instapay']),
      amount: n,
      status: z.enum(['pending', 'paid']),
      at: z.string(),
    }),
  ),
});
export type BudgetBoard = z.infer<typeof boardSchema>;

/** «الميزانية»: the month's money for points, where it went and what is left, for every member. */
export async function getBudgetBoard(phone: string): Promise<BudgetBoard> {
  return boardSchema.parse(await call(getSupabase().rpc('budget_board', { p_phone: phone })));
}

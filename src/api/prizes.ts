import { z } from 'zod';
import { call } from './call';
import { getSupabase } from './client';

export type PayMethod = 'vodafone' | 'instapay';
const method = z.enum(['vodafone', 'instapay', '']);

const cashPrizeSchema = z.object({
  round_id: z.string(),
  title: z.string(),
  drawn_at: z.string(),
  status: z.enum(['none', 'sent', 'review', 'paid', 'rejected']),
  method,
  /** Last four characters of the number. */
  tail: z.string(),
  reason: z.string(),
  /** When it reached this status. */
  at: z.string(),
});
export type CashPrize = z.infer<typeof cashPrizeSchema>;

/** The member's own prizes paid as money, newest first. */
export async function getCashPrizes(phone: string): Promise<CashPrize[]> {
  return z
    .array(cashPrizeSchema)
    .parse((await call(getSupabase().rpc('my_cash_prizes', { p_phone: phone }))) ?? []);
}

export async function sendPrizeAccount(
  phone: string,
  roundId: string,
  v: { method: PayMethod; account: string; fullName: string; confirm: boolean },
): Promise<CashPrize[]> {
  return z.array(cashPrizeSchema).parse(
    await call(
      getSupabase().rpc('prize_send', {
        p_phone: phone,
        p_round_id: roundId,
        p_method: v.method,
        p_account: v.account,
        p_full_name: v.fullName,
        p_confirm: v.confirm,
      }),
    ),
  );
}

/** Whether the member agreed to «جايزة واحدة لكل شخص»; with `agree`, they just did. */
export async function drawRule(phone: string, agree = false): Promise<boolean> {
  return z
    .boolean()
    .parse(await call(getSupabase().rpc('draw_rule', { p_phone: phone, p_agree: agree })));
}

const linkSchema = z.object({
  phone: z.string(),
  name: z.string(),
  governorate: z.string().nullish(),
  registered_at: z.string(),
  score: z.coerce.number(),
  why: z.array(z.object({ kind: z.string(), weight: z.coerce.number() })),
});
export type LinkedAccount = z.infer<typeof linkSchema>;

const adminPrizeSchema = z.object({
  round_id: z.string(),
  rank: z.coerce.number().nullable(),
  title: z.string(),
  drawn_at: z.string(),
  phone: z.string(),
  name: z.string(),
  governorate: z.string(),
  registered_at: z.string().nullable(),
  status: z.enum(['none', 'ready', 'review', 'paid', 'rejected']),
  method,
  account: z.string(),
  full_name: z.string(),
  reason: z.string(),
  /** The admin looked at it and passed it. */
  passed: z.boolean(),
  /** Rejected, and someone else was drawn in their place. */
  replaced: z.boolean(),
  links: z.array(linkSchema),
});
export type AdminPrize = z.infer<typeof adminPrizeSchema>;

export async function getAdminPrizes(): Promise<AdminPrize[]> {
  return z.array(adminPrizeSchema).parse((await call(getSupabase().rpc('admin_prizes'))) ?? []);
}

export type PrizeAction = 'approve' | 'reject' | 'paid' | 'again' | 'remind' | 'replace';

/** Returns the new winner's name after `replace`. */
export async function adminPrizeAction(
  p: Pick<AdminPrize, 'round_id' | 'phone'>,
  action: PrizeAction,
  reason = '',
): Promise<string> {
  const res = await call(
    getSupabase().rpc('admin_prize_action', {
      p_round_id: p.round_id,
      p_phone: p.phone,
      p_action: action,
      p_reason: reason,
    }),
  );
  return z.object({ name: z.string().default('') }).parse(res).name;
}

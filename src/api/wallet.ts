import { z } from 'zod';
import { call } from './call';
import { getSupabase } from './client';

const rulesSchema = z.object({
  enabled: z.boolean(),
  block_points: z.coerce.number(),
  block_piasters: z.coerce.number(),
  min_points: z.coerce.number(),
  min_hours: z.coerce.number(),
  min_followers: z.coerce.number(),
  wait_days: z.coerce.number(),
  month_budget: z.coerce.number(),
  /** Newer servers: the minimums double with each past conversion (1x, 2x, 4x…). */
  factor: z.coerce.number().optional(),
  conversions: z.coerce.number().optional(),
  /** «الاستخدام العادل»: days between conversions, ceilings of the doubling, and a monthly share. */
  cooldown_days: z.coerce.number().default(28),
  max_hours: z.coerce.number().default(90),
  max_points: z.coerce.number().default(560),
  max_followers: z.coerce.number().default(100),
  person_month_cap: z.coerce.number().default(10000),
});
export type MonetizeRules = z.infer<typeof rulesSchema>;

const historySchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('convert'),
    points: z.coerce.number(),
    amount: z.coerce.number(),
    at: z.string(),
    available_at: z.string(),
  }),
  z.object({
    kind: z.literal('payout'),
    status: z.enum(['pending', 'paid', 'rejected']),
    amount: z.coerce.number(),
    method: z.enum(['vodafone', 'instapay']),
    note: z.string().nullable().default(null),
    at: z.string(),
  }),
]);
export type WalletEntry = z.infer<typeof historySchema>;

const walletSchema = z.object({
  rules: rulesSchema,
  points: z.coerce.number(),
  balance_points: z.coerce.number(),
  hours: z.coerce.number(),
  /** The same 30 days in whole seconds (newer servers). */
  seconds: z.coerce.number().optional(),
  /** The round of hours since the last conversion (servers from 20270312000000). */
  round: z
    .object({
      n: z.coerce.number(),
      met: z.boolean(),
      /** The last day the hours stay reached, and the days to it (0: today). */
      until: z.string().nullable(),
      days_left: z.coerce.number().nullable(),
      expired: z.boolean().default(false),
      /** The hours from before the rounds count until that day. */
      kept_until: z.string().nullable(),
    })
    .optional(),
  followers: z.coerce.number(),
  eligible: z.boolean(),
  /** Set while the cooldown after the last conversion is running. */
  next_convert_at: z.string().nullable().optional(),
  blocks: z.coerce.number(),
  /** Why fewer blocks than the points allow (fair use): the monthly share or today's share. */
  limit: z.enum(['person', 'today']).nullable().optional(),
  person_left: z.coerce.number().optional(),
  budget_left: z.coerce.number(),
  balance: z.coerce.number(),
  available: z.coerce.number(),
  pending: z.coerce.number(),
  locked: z.array(z.object({ amount: z.coerce.number(), at: z.string() })),
  profile: z
    .object({
      full_name: z.string(),
      method: z.enum(['vodafone', 'instapay']),
      account: z.string(),
      national_id: z.string().nullable().default(null),
    })
    .nullable()
    .default(null),
  history: z.array(historySchema),
});
export type Wallet = z.infer<typeof walletSchema>;

export async function getWallet(phone: string): Promise<Wallet> {
  return walletSchema.parse(await call(getSupabase().rpc('my_wallet', { p_phone: phone })));
}

export async function convertPoints(phone: string): Promise<Wallet> {
  return walletSchema.parse(await call(getSupabase().rpc('wallet_convert', { p_phone: phone })));
}

export interface WithdrawInput {
  method: 'vodafone' | 'instapay';
  account: string;
  fullName: string;
  /** «أقر إن رقم المحفظة ده مسجّل باسمي»: needed the first time instead of the national ID. */
  confirm: boolean;
}

export async function withdraw(phone: string, w: WithdrawInput): Promise<Wallet> {
  return walletSchema.parse(
    await call(
      getSupabase().rpc('wallet_withdraw', {
        p_phone: phone,
        p_method: w.method,
        p_account: w.account,
        p_full_name: w.fullName,
        p_national_id: '',
        p_confirm: w.confirm,
      }),
    ),
  );
}

const requestSchema = z.object({
  id: z.string(),
  phone: z.string(),
  name: z.string(),
  full_name: z.string(),
  national_id: z.string().nullable().default(null),
  /** The member confirmed the wallet is in their name (instead of a national ID). */
  confirmed: z.boolean().default(false),
  /** The account of the member's last paid request, to notice a changed payout number. */
  prev_account: z.string().nullable().default(null),
  amount: z.coerce.number(),
  method: z.enum(['vodafone', 'instapay']),
  account: z.string(),
  status: z.enum(['pending', 'paid', 'rejected']),
  note: z.string().nullable().default(null),
  at: z.string(),
  joined_days: z.coerce.number(),
  hours: z.coerce.number(),
  capped_days: z.coerce.number(),
  paid_before: z.coerce.number(),
  same_name: z.coerce.number(),
  earned: z.record(z.string(), z.coerce.number()),
});
export type PayoutRequest = z.infer<typeof requestSchema>;

const adminSchema = z.object({
  rules: rulesSchema,
  month_converted: z.coerce.number(),
  month_paid: z.coerce.number(),
  wallets_total: z.coerce.number(),
  members: z.coerce.number(),
  requests: z.array(requestSchema),
});
export type AdminMonetize = z.infer<typeof adminSchema>;

export async function getAdminMonetize(): Promise<AdminMonetize> {
  return adminSchema.parse(await call(getSupabase().rpc('admin_monetize')));
}

export async function saveMonetizeRules(r: MonetizeRules): Promise<AdminMonetize> {
  await call(
    getSupabase().rpc('admin_monetize_settings', {
      p_enabled: r.enabled,
      p_block_points: r.block_points,
      p_block_piasters: r.block_piasters,
      p_min_points: r.min_points,
      p_min_hours: r.min_hours,
      p_min_followers: r.min_followers,
      p_wait_days: r.wait_days,
      p_month_budget: r.month_budget,
    }),
  );
  // «الاستخدام العادل»: cooldown, ceilings of the doubling and the monthly share per member.
  return adminSchema.parse(
    await call(
      getSupabase().rpc('admin_monetize_fair_settings', {
        p_cooldown_days: r.cooldown_days,
        p_max_hours: r.max_hours,
        p_max_points: r.max_points,
        p_max_followers: r.max_followers,
        p_person_month_cap: r.person_month_cap,
      }),
    ),
  );
}

export async function decidePayout(
  id: string,
  paid: boolean,
  note: string,
): Promise<AdminMonetize> {
  return adminSchema.parse(
    await call(getSupabase().rpc('admin_decide_payout', { p_id: id, p_paid: paid, p_note: note })),
  );
}

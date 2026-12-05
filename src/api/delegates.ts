import { z } from 'zod';
import { call } from './call';
import { getSupabase } from './client';

const PERMISSION = 'deliver_coupons';

const couponSchema = z.array(
  z.object({
    id: z.string(),
    title: z.string(),
    advertiser: z.string().default(''),
    redeemed: z.coerce.number(),
    used: z.coerce.number(),
  }),
);
export type DelegateCoupon = z.infer<typeof couponSchema>[number];

/** The coupons somebody else let me hand over (with how many were bought / delivered). */
export async function getDelegateCoupons(phone: string): Promise<DelegateCoupon[]> {
  return couponSchema.parse(await call(getSupabase().rpc('delegate_coupons', { p_phone: phone })));
}

const helpersSchema = z.array(
  z.object({ phone: z.string(), name: z.string(), created_at: z.string() }),
);
export type Helper = z.infer<typeof helpersSchema>[number];

/** The advertiser's helpers: members allowed to confirm delivery of their coupons. */
export async function getMyHelpers(phone: string): Promise<Helper[]> {
  return helpersSchema.parse(
    await call(getSupabase().rpc('advertiser_list_delegates', { p_phone: phone })),
  );
}

export async function addHelper(phone: string, target: string): Promise<void> {
  await call(
    getSupabase().rpc('advertiser_grant_delegate', {
      p_phone: phone,
      p_target: target,
      p_permission: PERMISSION,
    }),
  );
}

export async function removeHelper(phone: string, target: string): Promise<void> {
  await call(
    getSupabase().rpc('advertiser_revoke_delegate', {
      p_phone: phone,
      p_target: target,
      p_permission: PERMISSION,
    }),
  );
}

/** Admin: who may confirm delivery of every coupon (the table is readable by the admin only). */
export async function getAdminHelpers(phones: readonly string[]): Promise<Set<string>> {
  if (!phones.length) return new Set();
  const rows =
    (await call(
      getSupabase()
        .from('delegates')
        .select('member_phone')
        .is('scope_phone', null)
        .eq('permission', PERMISSION)
        .in('member_phone', [...phones]),
    )) ?? [];
  return new Set(rows.map((r) => r.member_phone));
}

export async function setAdminHelper(phone: string, on: boolean): Promise<void> {
  await call(
    on
      ? getSupabase().rpc('admin_grant_permission', { p_phone: phone, p_permission: PERMISSION })
      : getSupabase().rpc('admin_revoke_permission', { p_phone: phone, p_permission: PERMISSION }),
  );
}

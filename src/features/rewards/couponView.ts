import type { Coupon } from '@/api/engagement';

export type CouponSort = 'newest' | 'cheapest' | 'ending' | 'popular';
export const COUPON_SORTS: readonly CouponSort[] = ['newest', 'cheapest', 'ending', 'popular'];

/** 20% or less of the stock left (and something left). */
export function isLowStock(c: Pick<Coupon, 'quantity' | 'remaining'>): boolean {
  return c.remaining > 0 && c.quantity > 0 && c.remaining / c.quantity <= 0.2;
}

/** Hours left when the coupon ends within 48 hours, else null. */
export function hoursLeft(c: Pick<Coupon, 'expires_at'>, now: number): number | null {
  if (!c.expires_at) return null;
  const ms = Date.parse(c.expires_at) - now;
  return ms > 0 && ms <= 48 * 3_600_000 ? Math.max(1, Math.ceil(ms / 3_600_000)) : null;
}

/** Share of the stock already taken, 0..100. */
export function soldPercent(c: Pick<Coupon, 'quantity' | 'remaining'>): number {
  if (c.quantity <= 0) return 0;
  return Math.round(((c.quantity - c.remaining) / c.quantity) * 100);
}

/** Coupons a member can see: all of Egypt, or their own governorate (visitors see all). */
export function couponsForGovernorate(list: readonly Coupon[], governorate: string): Coupon[] {
  return list.filter((c) => !governorate || !c.governorate || c.governorate === governorate);
}

export function sortCoupons(list: readonly Coupon[], sort: CouponSort): Coupon[] {
  const time = (c: Coupon) => (c.expires_at ? Date.parse(c.expires_at) : Number.POSITIVE_INFINITY);
  const created = (c: Coupon) => Date.parse(c.created_at) || 0;
  return [...list].sort((a, b) => {
    if (sort === 'cheapest') return a.points_cost - b.points_cost || created(b) - created(a);
    if (sort === 'ending') return time(a) - time(b);
    if (sort === 'popular')
      return b.quantity - b.remaining - (a.quantity - a.remaining) || created(b) - created(a);
    return created(b) - created(a);
  });
}

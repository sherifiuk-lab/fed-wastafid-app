export interface Promo {
  id: string;
  name: string;
  governorate: string;
  coupons: boolean;
  rewards: boolean;
  link: string | null;
}

/** Reads the advertiser promo the admin attached to a notice (null when there is none). */
export function promoOf(data: Record<string, unknown> | null | undefined): Promo | null {
  const p = data?.promo;
  if (!p || typeof p !== 'object') return null;
  const o = p as Record<string, unknown>;
  if (typeof o.id !== 'string' || typeof o.name !== 'string') return null;
  const link = typeof o.link === 'string' && o.link.startsWith('https://') ? o.link : null;
  return {
    id: o.id,
    name: o.name,
    governorate: typeof o.governorate === 'string' ? o.governorate : '',
    coupons: Number(o.coupons) > 0,
    rewards: Number(o.rewards) > 0,
    link,
  };
}

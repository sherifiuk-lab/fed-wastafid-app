import type { Ad, AdCategory } from '@/api/home';

/** «جديد»: ads published in the last 24 hours. */
export const NEW_TAB = 'new';
export const NEW_WINDOW_MS = 24 * 60 * 60 * 1000;

export interface AdTab {
  /** A category id, or NEW_TAB. */
  id: string;
  name: string;
  /** #rrggbb; null for «جديد» (drawn in the live colour). */
  color: string | null;
  count: number;
}

/** The ads for this member: their governorate's and all of Egypt's (guests see every ad). */
export function adsForGovernorate(ads: readonly Ad[], governorate: string): Ad[] {
  if (!governorate) return [...ads];
  return ads.filter((a) => !a.governorate || a.governorate === governorate);
}

const isNew = (ad: Ad, now: number) => {
  const created = Date.parse(ad.createdAt);
  return Number.isFinite(created) && now - created < NEW_WINDOW_MS;
};

/** Does `ad` belong to tab `tab`? */
export function inTab(ad: Ad, tab: string, now: number): boolean {
  return tab === NEW_TAB ? isNew(ad, now) : ad.category?.id === tab;
}

/** «جديد» first (when there is one), then the categories with ads, the fullest first. */
export function adTabs(ads: readonly Ad[], now: number, newName: string): AdTab[] {
  const byCategory = new Map<string, { category: AdCategory; count: number; first: number }>();
  ads.forEach((ad, i) => {
    if (!ad.category) return;
    const entry = byCategory.get(ad.category.id);
    if (entry) entry.count += 1;
    else byCategory.set(ad.category.id, { category: ad.category, count: 1, first: i });
  });
  const categories = [...byCategory.values()]
    .sort((a, b) => b.count - a.count || a.first - b.first)
    .map(({ category, count }) => ({
      id: category.id,
      name: category.name,
      color: category.color,
      count,
    }));
  const fresh = ads.filter((a) => isNew(a, now)).length;
  return fresh
    ? [{ id: NEW_TAB, name: newName, color: null, count: fresh }, ...categories]
    : categories;
}

/** The tab's ads first (in the usual order), then all the others (also in the usual order). */
export function orderForTab(ads: readonly Ad[], tab: string | null, now: number): Ad[] {
  if (!tab) return [...ads];
  return [...ads.filter((a) => inTab(a, tab, now)), ...ads.filter((a) => !inTab(a, tab, now))];
}

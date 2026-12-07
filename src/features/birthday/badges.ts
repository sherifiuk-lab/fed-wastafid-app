/** Commitment badges by days counted so far. */
export const BADGES = [
  { key: 'd7', days: 7 },
  { key: 'd30', days: 30 },
  { key: 'd100', days: 100 },
] as const;

export type BadgeKey = (typeof BADGES)[number]['key'];

export function badgeStates(totalDays: number): { key: BadgeKey; days: number; earned: boolean }[] {
  return BADGES.map((b) => ({ ...b, earned: totalDays >= b.days }));
}

/** Days left until the next badge (null once all are earned). */
export function nextBadge(totalDays: number): { days: number; left: number } | null {
  const next = BADGES.find((b) => totalDays < b.days);
  return next ? { days: next.days, left: next.days - totalDays } : null;
}

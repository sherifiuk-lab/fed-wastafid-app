/** Follower badges (the server decides which one a member has). */
export const BADGES = {
  sprout: { emoji: '🌱', bg: '#e0f5ee', fg: '#005c4b', at: 10 },
  gem: { emoji: '💎', bg: '#e7f0ff', fg: '#1c4fa8', at: 50 },
  fire: { emoji: '🔥', bg: '#ffe8d6', fg: '#9a3a00', at: 100 },
  crown: { emoji: '👑', bg: '#fff3cc', fg: '#6b4a00', at: 500 },
  // Finished the first-week journey (shown when no other badge is earned).
  tree: { emoji: '🌳', bg: '#e0f5ee', fg: '#005c4b', at: 0 },
  star: { emoji: '⭐', bg: '#fff3cc', fg: '#6b4a00', at: 0 },
} as const;
export type BadgeKey = keyof typeof BADGES;

export const badgeOf = (k: string | null | undefined) =>
  k && k in BADGES ? { key: k as BadgeKey, ...BADGES[k as BadgeKey] } : null;

/** The ladder shown on «الأكثر متابعة» (⭐ is earned per governorate, not by a count). */
export const LADDER: BadgeKey[] = ['sprout', 'gem', 'fire', 'crown', 'star'];

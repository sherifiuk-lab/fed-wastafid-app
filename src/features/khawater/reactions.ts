import type { ReactionKind } from '@/api/posts';

/** The six reactions, in the order of the picker. Colours keep 4.5:1 on white. */
export const REACTIONS: { key: ReactionKind; emoji: string; color: string; bg: string }[] = [
  { key: 'like', emoji: '👍', color: '#1b6ad1', bg: '#1b74e4' },
  { key: 'love', emoji: '❤️', color: '#c81e3a', bg: '#e41e3f' },
  { key: 'haha', emoji: '😂', color: '#8a5a00', bg: '#f7b125' },
  { key: 'wow', emoji: '😮', color: '#8a5a00', bg: '#f7b125' },
  { key: 'sad', emoji: '😢', color: '#8a5a00', bg: '#f7b125' },
  { key: 'pray', emoji: '🙏', color: '#5f3dc4', bg: '#7950f2' },
];

export const reactionOf = (k: string | null | undefined) =>
  REACTIONS.find((r) => r.key === k) ?? null;

/** The most used kinds first (at most three faces in the summary). */
export function topKinds(counts: Record<string, number>, max = 3): ReactionKind[] {
  return REACTIONS.filter((r) => (counts[r.key] ?? 0) > 0)
    .sort((a, b) => (counts[b.key] ?? 0) - (counts[a.key] ?? 0))
    .slice(0, max)
    .map((r) => r.key);
}

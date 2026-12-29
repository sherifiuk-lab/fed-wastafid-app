/** The reactions of a broadcast, as live_react() knows them. */
export const REACTIONS = [
  { kind: 'heart', icon: '❤️' },
  { kind: 'like', icon: '👍' },
  { kind: 'laugh', icon: '😂' },
  { kind: 'wow', icon: '😮' },
  { kind: 'fire', icon: '🔥' },
] as const;
export type ReactionKind = (typeof REACTIONS)[number]['kind'];

/** What others sent since the last answer: the new totals less the old ones and my own. */
export function newReactions(
  before: Record<string, number>,
  now: Record<string, number>,
  mine: Record<string, number>,
): { kind: ReactionKind; n: number }[] {
  return REACTIONS.flatMap(({ kind }) => {
    const n = (now[kind] ?? 0) - (before[kind] ?? 0) - (mine[kind] ?? 0);
    return n > 0 ? [{ kind, n }] : [];
  });
}

const FAR = 60;

/** Sideways and far enough: to the right hides the comments, to the left brings them back. */
export function swipeOf(dx: number, dy: number): 'hide' | 'show' | null {
  if (Math.abs(dx) < FAR || Math.abs(dx) < Math.abs(dy) * 1.5) return null;
  return dx > 0 ? 'hide' : 'show';
}

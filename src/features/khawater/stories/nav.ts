import type { StoryCard } from '@/api/stories';

export interface StoryPos {
  card: number;
  item: number;
}

/** The story after this one: the next of the same member, else the next member's first unseen. */
export function nextPos(
  cards: StoryCard[],
  pos: StoryPos,
  startOf: (c: StoryCard) => number,
): StoryPos | null {
  const card = cards[pos.card];
  if (card && pos.item + 1 < card.items.length) return { card: pos.card, item: pos.item + 1 };
  const following = cards[pos.card + 1];
  return following ? { card: pos.card + 1, item: startOf(following) } : null;
}

/** The one before: within the same member, else the previous member from their first story. */
export function prevPos(pos: StoryPos): StoryPos | null {
  if (pos.item > 0) return { card: pos.card, item: pos.item - 1 };
  if (pos.card > 0) return { card: pos.card - 1, item: 0 };
  return null;
}

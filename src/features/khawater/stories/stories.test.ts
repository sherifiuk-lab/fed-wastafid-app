import { QueryClient } from '@tanstack/react-query';
import { describe, expect, it } from 'vitest';
import type { StoryCard, StoryItem } from '@/api/stories';
import { storySize } from './media';
import { nextPos, prevPos } from './nav';
import { dropLocally, firstUnseen, markSeenLocally, storyKeys } from './queries';

const item = (id: string, seen = false): StoryItem => ({
  id,
  url: `https://media.example/${id}.webp`,
  type: 'image',
  poster: '',
  w: 1080,
  h: 1920,
  caption: '',
  created_at: '2026-12-19T10:00:00Z',
  expires_at: '2026-12-20T10:00:00Z',
  seen,
  pinned: false,
  post_id: null,
  views: null,
});
const card = (who: string, items: StoryItem[]): StoryCard => ({
  author: { id: who, name: who, avatar: '' },
  mine: false,
  pinned: false,
  all_seen: items.every((i) => i.seen),
  items,
});

describe('storySize', () => {
  it('fits a big photo inside 1080×1920 and keeps its shape', () => {
    expect(storySize(3000, 4000)).toEqual({ width: 1080, height: 1440 });
    expect(storySize(4000, 3000)).toEqual({ width: 1080, height: 810 });
    expect(storySize(1080, 4000)).toEqual({ width: 518, height: 1920 });
  });
  it('never enlarges a small one', () => {
    expect(storySize(600, 800)).toEqual({ width: 600, height: 800 });
  });
  it('gives nothing for a broken size', () => {
    expect(storySize(0, 100)).toEqual({ width: 0, height: 0 });
  });
});

describe('moving between stories', () => {
  const cards = [
    card('a', [item('a1', true), item('a2')]),
    card('b', [item('b1', true), item('b2')]),
  ];
  it('goes through one member, then starts the next one at their first unseen', () => {
    expect(nextPos(cards, { card: 0, item: 0 }, firstUnseen)).toEqual({ card: 0, item: 1 });
    expect(nextPos(cards, { card: 0, item: 1 }, firstUnseen)).toEqual({ card: 1, item: 1 });
    expect(nextPos(cards, { card: 1, item: 1 }, firstUnseen)).toBeNull();
  });
  it('goes back within a member, then to the previous member from the start', () => {
    expect(prevPos({ card: 1, item: 1 })).toEqual({ card: 1, item: 0 });
    expect(prevPos({ card: 1, item: 0 })).toEqual({ card: 0, item: 0 });
    expect(prevPos({ card: 0, item: 0 })).toBeNull();
  });
  it('starts a fully seen member from the first one', () => {
    expect(firstUnseen(card('c', [item('c1', true), item('c2', true)]))).toBe(0);
  });
});

describe('the row in the cache', () => {
  it('marks one seen and the card all seen when it was the last', () => {
    const qc = new QueryClient();
    qc.setQueryData(storyKeys.row('p'), [card('a', [item('a1', true), item('a2')])]);
    markSeenLocally(qc, 'p', 'a2');
    const [c] = qc.getQueryData<StoryCard[]>(storyKeys.row('p')) ?? [];
    expect(c?.items.map((i) => i.seen)).toEqual([true, true]);
    expect(c?.all_seen).toBe(true);
  });
  it('drops a story, and the card with its last one', () => {
    const qc = new QueryClient();
    qc.setQueryData(storyKeys.row('p'), [
      card('a', [item('a1')]),
      card('b', [item('b1'), item('b2')]),
    ]);
    dropLocally(qc, 'p', 'a1');
    dropLocally(qc, 'p', 'b2');
    const cards = qc.getQueryData<StoryCard[]>(storyKeys.row('p')) ?? [];
    expect(cards.map((c) => c.author.id)).toEqual(['b']);
    expect(cards[0]?.items.map((i) => i.id)).toEqual(['b1']);
  });
});

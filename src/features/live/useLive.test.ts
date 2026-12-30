import { describe, expect, it } from 'vitest';
import type { LiveComment } from '@/api/live';
import { mergeComments } from './useLive';

const c = (id: number): LiveComment => ({
  id,
  body: `c${String(id)}`,
  mine: false,
  host: false,
  member: 'm',
  avatar: '',
  name: 'منى',
});
const ids = (x: LiveComment[]) => x.map((y) => y.id);

describe('live comments', () => {
  it('adds new ones once, drops hidden ones, keeps the latest 80', () => {
    expect(ids(mergeComments([c(1), c(2)], [c(2), c(3)], [1]))).toEqual([2, 3]);
    const many = Array.from({ length: 100 }, (_, i) => c(i + 1));
    expect(mergeComments([], many, [])).toHaveLength(80);
    expect(ids(mergeComments([], many, [])).at(-1)).toBe(100);
  });
});

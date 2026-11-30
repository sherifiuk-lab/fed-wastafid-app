import { describe, expect, it } from 'vitest';
import { getRank } from './rank';

describe('getRank', () => {
  it.each([
    [0, 'new'],
    [2, 'new'],
    [3, 'active'],
    [9, 'active'],
    [10, 'ambassador'],
    [24, 'ambassador'],
    [25, 'leader'],
    [999, 'leader'],
  ] as const)('%i points -> %s', (points, key) => {
    expect(getRank(points).key).toBe(key);
  });

  it('reports what is left to the next rank', () => {
    expect(getRank(5)).toEqual({ key: 'active', next: 'ambassador', remaining: 5, progress: 29 });
    expect(getRank(30)).toEqual({ key: 'leader', next: null, remaining: 0, progress: 100 });
  });
});

import { describe, expect, it } from 'vitest';
import { netOf, pickActive, preloadOf, windowOf } from './plan';

const spots = [0, 500, 1000, 1500, 2000, 2500, 3000].map((top) => ({ top, height: 300 }));
const at = (y: number) => spots.map((s) => ({ ...s, top: s.top - y }));

describe('the videos of the feed', () => {
  it('plays one: most of it on screen, the nearest to the middle', () => {
    expect(pickActive(at(0), 50, 800)).toBe(1);
    expect(pickActive(at(600), 50, 800)).toBe(2);
    expect(pickActive(at(330), 0, 150)).toBe(-1);
    // Taller than the screen: as much as fits counts.
    expect(pickActive([{ top: -100, height: 2000 }], 0, 800)).toBe(0);
  });

  it('gets the next four ready in the way the finger goes, and keeps two', () => {
    expect(windowOf(at(600), 2, 425, 1)).toEqual([2, 3, 4, 5, 6, 1, 0]);
    expect(windowOf(at(2100), 5, 425, -1)).toEqual([5, 4, 3, 2, 1, 6]);
    // Nothing on screen: from the next one.
    expect(windowOf(at(-2000), -1, 425, 1)).toEqual([0, 1, 2, 3, 4]);
    expect(windowOf(at(9000), -1, 425, 1)).toEqual([6, 5]);
    expect(windowOf([], -1, 425, 1)).toEqual([]);
  });

  it('spends less where the connection is slow or being saved', () => {
    expect(netOf()).toBe('fast');
    expect(netOf({ effectiveType: '3g' })).toBe('slow');
    expect(netOf({ effectiveType: '4g', saveData: true })).toBe('saving');
    const all = (net: 'fast' | 'slow' | 'saving', going = true) =>
      [0, 1, 2, 4].map((r) => preloadOf(r, net, going));
    expect(all('fast')).toEqual(['auto', 'auto', 'auto', 'auto']);
    expect(all('fast', false)).toEqual(['auto', 'metadata', 'metadata', 'metadata']);
    expect(all('slow')).toEqual(['auto', 'auto', 'metadata', 'metadata']);
    expect(all('saving')).toEqual(['auto', 'metadata', 'none', 'none']);
  });
});

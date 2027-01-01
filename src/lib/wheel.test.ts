import { describe, expect, it } from 'vitest';
import {
  openSegments,
  buildSegments,
  formatClock,
  labelTransform,
  sliceAtPointer,
  slicePath,
  spinTarget,
  truncateLabel,
} from './wheel';

const people = (n: number) =>
  Array.from({ length: n }, (_, i) => ({ name: `اسم ${String(i + 1)}`, key: `k${String(i)}` }));

describe('buildSegments', () => {
  it('fills at least 8 slices by repeating entrants', () => {
    const segs = buildSegments(people(3), 'مكانك هنا');
    expect(segs).toHaveLength(8);
    expect(segs.map((s) => s.key)).toEqual(['k0', 'k1', 'k2', 'k0', 'k1', 'k2', 'k0', 'k1']);
  });

  it('shows a placeholder when nobody joined yet', () => {
    expect(
      buildSegments([], 'مكانك هنا').every((s) => s.label === 'مكانك هنا' && s.key === ''),
    ).toBe(true);
  });

  it('keeps up to 24 entrants, one slice each', () => {
    expect(buildSegments(people(24), '-')).toHaveLength(24);
  });

  it('never puts the same colour side by side, including the seam', () => {
    for (const n of [8, 9, 12, 17, 24]) {
      const segs = buildSegments(people(n), '-');
      segs.forEach((s, i) => {
        expect(s.color).not.toBe(segs[(i + 1) % segs.length]?.color);
      });
    }
  });

  it('uses dark text on light slices', () => {
    const gold = buildSegments(people(8), '-').find((s) => s.color === '#F2B100');
    expect(gold?.textColor).toBe('#0F0F0F');
  });
});

describe('geometry', () => {
  it('truncates long names', () => {
    expect(truncateLabel('عبد الرحمن محمد')).toBe('عبد الرحمن…');
    expect(truncateLabel('منى علي')).toBe('منى علي');
  });

  it('draws slices from 12 o’clock clockwise', () => {
    expect(slicePath(0, 4, 100)).toBe('M0,0 L0.00,-100.00 A100,100 0 0 1 100.00,0.00 Z');
  });

  it('flips labels on the left half only', () => {
    expect(labelTransform(0, 8, 100).flipped).toBe(false);
    expect(labelTransform(3, 8, 100).flipped).toBe(false);
    expect(labelTransform(4, 8, 100).flipped).toBe(true);
    expect(labelTransform(7, 8, 100)).toMatchObject({
      transform: 'rotate(427.50) translate(-58.0,0)',
      flipped: true,
    });
  });
});

describe('openSegments', () => {
  it('leaves room for those who have not joined yet, up to four places', () => {
    const free = (n: number, left: number) =>
      openSegments(people(n), left, 'مكانك؟').filter((s) => s.label === 'مكانك؟').length;
    expect(free(0, 10)).toBe(8);
    expect(free(6, 2)).toBe(2);
    expect(free(20, 30)).toBe(4);
    expect(free(12, 0)).toBe(0);
    expect(openSegments(people(9), 1, 'مكانك؟').map((s) => s.key)[8]).toBe('k8');
  });
});

describe('spinTarget', () => {
  it('stops with the winner under the pointer, after full turns, always forward', () => {
    for (const n of [8, 13, 24]) {
      for (let index = 0; index < n; index += 1) {
        for (const start of [0, 37, 725.5]) {
          for (const jitter of [-0.3, 0, 0.3]) {
            const end = spinTarget(start, index, n, 6, jitter);
            expect(sliceAtPointer(end, n)).toBe(index);
            expect(end - start).toBeGreaterThanOrEqual(6 * 360);
            expect(end - start).toBeLessThan(7 * 360);
          }
        }
      }
    }
  });
});

describe('formatClock', () => {
  it('formats mm:ss and clamps at zero', () => {
    expect(formatClock(59 * 60 * 1000)).toBe('59:00');
    expect(formatClock(61_001)).toBe('01:02');
    expect(formatClock(-5)).toBe('00:00');
    expect(formatClock((10 * 60 + 39) * 60_000 + 26_000)).toBe('10:39:26');
    expect(formatClock(3_600_000)).toBe('1:00:00');
  });
});

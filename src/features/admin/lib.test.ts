import { describe, expect, it } from 'vitest';
import {
  adUrlProblem,
  fromLocalInput,
  normalizeAdUrl,
  reorder,
  reorderWithin,
  toCsv,
  toLocalInput,
  weeksFromNow,
} from './lib';

describe('admin helpers', () => {
  it('builds Excel-friendly CSV', () => {
    expect(
      toCsv([
        ['الاسم', 'رقم'],
        ['منى "م"', '010'],
      ]),
    ).toBe('﻿"الاسم","رقم"\n"منى ""م""","010"');
  });

  it('normalizes media links', () => {
    expect(normalizeAdUrl('example.com/a.jpg')).toBe('https://example.com/a.jpg');
    expect(normalizeAdUrl('http://cdn.x/v.mp4')).toBe('https://cdn.x/v.mp4');
    expect(normalizeAdUrl('https://www.dropbox.com/s/abc/v.mp4?dl=0')).toBe(
      'https://www.dropbox.com/s/abc/v.mp4?raw=1',
    );
    expect(normalizeAdUrl('https://drive.google.com/file/d/1AbC_d-9/view?usp=sharing')).toBe(
      'https://drive.google.com/uc?export=view&id=1AbC_d-9',
    );
  });

  it('rejects links that cannot play inline', () => {
    expect(adUrlProblem('https://www.facebook.com/page/videos/1')).toBeNull();
    expect(adUrlProblem('https://www.tiktok.com/@shop/video/7300000000000000001')).toBeNull();
    expect(adUrlProblem('https://vm.tiktok.com/ZMabc/')).toBeNull();
    expect(adUrlProblem('https://www.facebook.com/somepage')).toBe('social');
    expect(adUrlProblem('https://x.com/shop/status/1')).toBe('social');
    expect(adUrlProblem('ftp://x')).toBe('badUrl');
    expect(adUrlProblem('https://youtu.be/dQw4w9WgXcQ')).toBeNull();
  });

  it('handles expiry times', () => {
    expect(weeksFromNow(2, Date.UTC(2026, 0, 1))).toBe('2026-01-15T00:00:00.000Z');
    const iso = '2026-12-05T18:30:00.000Z';
    expect(fromLocalInput(toLocalInput(iso))).toBe(iso);
    expect(fromLocalInput('')).toBeNull();
  });

  it('reorders and renumbers', () => {
    const list = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
    expect(reorder(list, 2, -1)).toEqual([
      { id: 'a', sort_order: 1 },
      { id: 'c', sort_order: 2 },
      { id: 'b', sort_order: 3 },
    ]);
    expect(reorder(list, 0, -1)).toEqual([]);
  });

  it("reorders inside one group, keeping the group's own sort_order values", () => {
    // A category's ads sit at 2, 5 and 9 in the whole strip: moving one only swaps those values.
    const group = [
      { id: 'a', sort_order: 2 },
      { id: 'b', sort_order: 5 },
      { id: 'c', sort_order: 9 },
    ];
    expect(reorderWithin(group, 2, -1)).toEqual([
      { id: 'a', sort_order: 2 },
      { id: 'c', sort_order: 5 },
      { id: 'b', sort_order: 9 },
    ]);
    expect(reorderWithin(group, 0, -1)).toEqual([]);
    // Equal values (never numbered) still come out strictly increasing.
    expect(
      reorderWithin(
        [
          { id: 'x', sort_order: 0 },
          { id: 'y', sort_order: 0 },
        ],
        1,
        -1,
      ),
    ).toEqual([
      { id: 'y', sort_order: 0 },
      { id: 'x', sort_order: 1 },
    ]);
  });
});

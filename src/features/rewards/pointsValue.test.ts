import { describe, expect, it } from 'vitest';
import type { MonetizeRules } from '@/api/wallet';
import { pointsValueNote } from './pointsValue';

const rules: MonetizeRules = {
  enabled: true,
  block_points: 500,
  block_piasters: 2500,
  min_points: 500,
  min_hours: 15,
  min_followers: 25,
  wait_days: 28,
  month_budget: 200000,
  cooldown_days: 28,
  max_hours: 90,
  max_points: 560,
  max_followers: 100,
  person_month_cap: 10000,
};
const wallet = { rules, eligible: true };

describe('pointsValueNote', () => {
  it('values the deducted points and says what is left', () => {
    expect(pointsValueNote(wallet, 100, 640, true)).toEqual({ piasters: 500, left: 540 });
  });

  it('is hidden for members who do not qualify yet', () => {
    expect(pointsValueNote({ rules, eligible: false }, 100, 640, true)).toBeNull();
  });

  it('is hidden when money is off', () => {
    expect(
      pointsValueNote({ rules: { ...rules, enabled: false }, eligible: true }, 100, 640, true),
    ).toBeNull();
  });

  it('is hidden when the draw does not deduct or the wallet is not loaded', () => {
    expect(pointsValueNote(wallet, 100, 640, false)).toBeNull();
    expect(pointsValueNote(undefined, 100, 640, true)).toBeNull();
  });

  it('never shows a negative balance', () => {
    expect(pointsValueNote(wallet, 100, 60, true)?.left).toBe(0);
  });
});

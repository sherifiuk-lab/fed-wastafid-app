import { describe, expect, it } from 'vitest';
import { nextRewardProgress } from './rewardProgress';

const rewards = [
  { title: 'هدية', points: 20 },
  { title: 'قسيمة', points: 5 },
  { title: 'VIP', points: 10 },
];

describe('nextRewardProgress', () => {
  it('points at the nearest reward above the balance, from the previous step', () => {
    expect(nextRewardProgress(7, rewards)).toEqual({
      state: 'next',
      title: 'VIP',
      remaining: 3,
      percent: 40,
    });
    expect(nextRewardProgress(0, rewards)).toMatchObject({
      title: 'قسيمة',
      remaining: 5,
      percent: 4,
    });
  });

  it('handles no rewards and having enough for all', () => {
    expect(nextRewardProgress(3, [])).toEqual({ state: 'none', percent: 0 });
    expect(nextRewardProgress(25, rewards)).toEqual({ state: 'all', percent: 100 });
  });
});

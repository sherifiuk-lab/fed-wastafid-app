import { describe, expect, it } from 'vitest';
import { percent, wholeMinutes } from './presenceMath';

describe('presence math', () => {
  it('turns seconds into whole minutes and a bar percentage', () => {
    expect(wholeMinutes(599)).toBe(9);
    expect(percent(900, 1800)).toBe(50);
    expect(percent(5000, 1800)).toBe(100);
    expect(percent(10, 0)).toBe(0);
  });
});

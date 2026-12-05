import { describe, expect, it } from 'vitest';
import { isPortrait } from './media';

describe('isPortrait', () => {
  it('blocks upright videos only', () => {
    expect(isPortrait(1080, 1920)).toBe(true);
    expect(isPortrait(1920, 1080)).toBe(false);
    expect(isPortrait(1000, 1000)).toBe(false);
    expect(isPortrait(1000, 1010)).toBe(false);
    expect(isPortrait(0, 0)).toBe(false);
  });
});

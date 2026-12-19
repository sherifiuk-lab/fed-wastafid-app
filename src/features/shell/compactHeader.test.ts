import { describe, expect, it } from 'vitest';
import { isCompactHeaderPath } from './compactHeader';

describe('isCompactHeaderPath', () => {
  it('is only the «خواطر» list', () => {
    expect(isCompactHeaderPath('/khawater')).toBe(true);
    expect(isCompactHeaderPath('/khawater/')).toBe(true);
    expect(isCompactHeaderPath('/khawater/3f2504e0-4f89-11d3-9a0c-0305e82c3301')).toBe(false);
    expect(isCompactHeaderPath('/')).toBe(false);
    expect(isCompactHeaderPath('/tree')).toBe(false);
  });
});

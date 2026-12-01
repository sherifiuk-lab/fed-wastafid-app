import { describe, expect, it } from 'vitest';
import { formatCompact } from './format';

describe('formatCompact', () => {
  it('keeps small numbers as they are', () => {
    expect(formatCompact(0)).toBe('0');
    expect(formatCompact(999)).toBe('999');
  });
  it('shortens thousands and millions like 1.2k', () => {
    expect(formatCompact(1234)).toBe('1.2k');
    expect(formatCompact(15_000)).toBe('15k');
    expect(formatCompact(1_250_000)).toBe('1.3m');
  });
});

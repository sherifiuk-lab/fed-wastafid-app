import { describe, expect, it } from 'vitest';
import { prizeCode, prizeCodes } from './prizeCodes';

describe('prize codes', () => {
  it('look like FW-XXXX-XXXX without look-alike characters', () => {
    for (let i = 0; i < 50; i++)
      expect(prizeCode()).toMatch(/^FW-[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}$/);
  });
  it('one per winner, one per line', () => {
    expect(prizeCodes(3).split('\n')).toHaveLength(3);
    expect(prizeCodes(0)).toBe('');
  });
  it('are random', () => {
    expect(new Set(Array.from({ length: 100 }, () => prizeCode())).size).toBe(100);
  });
});

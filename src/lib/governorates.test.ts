import { describe, expect, it } from 'vitest';
import { GOVERNORATES, governorateOptions } from './governorates';

describe('governorates', () => {
  it('lists the 27 governorates once, each within the 40-char DB limit', () => {
    expect(GOVERNORATES).toHaveLength(27);
    expect(new Set(GOVERNORATES).size).toBe(27);
    expect(GOVERNORATES.every((g) => g.length <= 40)).toBe(true);
  });

  it('keeps a legacy stored value selectable', () => {
    expect(governorateOptions('أخرى')).toContain('أخرى');
    expect(governorateOptions('القاهرة')).toHaveLength(27);
  });
});

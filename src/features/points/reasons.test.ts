import { describe, expect, it } from 'vitest';
import { dayLabel, reasonKey } from './reasons';

describe('points reasons', () => {
  it('maps unknown reasons to other', () => {
    expect(reasonKey('presence')).toBe('presence');
    expect(reasonKey('something_new')).toBe('other');
  });

  it('names today and yesterday in Cairo time', () => {
    const now = new Date('2026-12-08T10:00:00Z');
    const labels = { today: 'T', yesterday: 'Y' };
    expect(dayLabel('2026-12-08T08:00:00Z', now, labels)).toBe('T');
    expect(dayLabel('2026-12-07T08:00:00Z', now, labels)).toBe('Y');
    // 23:30 UTC on the 7th is already the 8th in Cairo.
    expect(dayLabel('2026-12-07T23:30:00Z', now, labels)).toBe('T');
    expect(dayLabel('2026-12-01T08:00:00Z', now, labels)).not.toBe('T');
  });
});

import { describe, expect, it } from 'vitest';
import { dayGroup, hhmm, iconOf } from './categories';

describe('notification categories', () => {
  it('groups by Cairo day', () => {
    const now = new Date('2026-12-08T10:00:00Z');
    expect(dayGroup('2026-12-08T08:00:00Z', now)).toBe('today');
    expect(dayGroup('2026-12-07T08:00:00Z', now)).toBe('yesterday');
    expect(dayGroup('2026-12-04T08:00:00Z', now)).toBe('week');
    expect(dayGroup('2026-11-20T08:00:00Z', now)).toBe('older');
  });
  it('formats quiet hours and picks icons', () => {
    expect(hhmm(1380)).toBe('23:00');
    expect(hhmm(480)).toBe('08:00');
    expect(iconOf('draw_win', 'system')).toBe('🏆');
    expect(iconOf('system', 'follows')).toBe('👤');
  });
});

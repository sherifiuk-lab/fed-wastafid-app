import { describe, expect, it } from 'vitest';
import { relativeTime } from './relativeTime';

const now = Date.UTC(2026, 11, 1, 12, 0, 0);
const ago = (s: number) => new Date(now - s * 1000).toISOString();

describe('relativeTime', () => {
  it('uses the largest fitting unit and Western digits', () => {
    expect(relativeTime(ago(5 * 60), now)).toMatch(/5/);
    expect(relativeTime(ago(5 * 60), now)).toMatch(/دقائق|دقيقة/);
    expect(relativeTime(ago(3 * 3600), now)).toMatch(/3 ساعات/);
    expect(relativeTime(ago(10), now)).toBe('الآن');
  });
});

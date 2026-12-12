import { beforeEach, describe, expect, it } from 'vitest';
import { ApiError } from '@/api/errors';
import { pageOf, resetClientErrorLog, toReport } from './errorLog';

describe('client error reports', () => {
  beforeEach(() => {
    resetClientErrorLog();
  });

  it('drops the query string, which can hold phone numbers', () => {
    expect(pageOf('#/tree?r=01012345678')).toBe('#/tree');
    expect(pageOf('')).toBe('#/');
  });

  it('sends a crash once per page and message', () => {
    const e = new TypeError("Cannot read properties of undefined (reading 'trim')");
    expect(toReport(e, '#/tree')?.message).toBe(
      "TypeError: Cannot read properties of undefined (reading 'trim')",
    );
    expect(toReport(e, '#/tree')).toBeNull();
    expect(toReport(e, '#/points')?.page).toBe('#/points');
  });

  it('skips server answers and browser noise', () => {
    expect(toReport(new ApiError('x', 'network'), '#/')).toBeNull();
    expect(toReport(new Error('ResizeObserver loop limit exceeded'), '#/')).toBeNull();
    expect(toReport('Script error.', '#/')).toBeNull();
  });

  it('sends at most 5 per app open', () => {
    const sentCount = Array.from({ length: 9 }, (_, i) =>
      toReport(new Error(`e${String(i)}`), '#/'),
    ).filter(Boolean).length;
    expect(sentCount).toBe(5);
  });
});

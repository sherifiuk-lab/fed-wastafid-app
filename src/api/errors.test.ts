import { describe, expect, it } from 'vitest';
import { ApiError, isSessionExpired, toApiError } from './errors';

describe('toApiError', () => {
  it('flags an expired session by errcode', () => {
    const e = toApiError({ code: '28000', message: 'انتهت الجلسة، سجّل الدخول مرة أخرى' });
    expect(e.kind).toBe('session-expired');
    expect(isSessionExpired(e)).toBe(true);
  });

  it('keeps database messages as they are', () => {
    const e = toApiError({ code: 'P0001', message: 'الكود الحالي غير صحيح' });
    expect(e).toBeInstanceOf(ApiError);
    expect(e.message).toBe('الكود الحالي غير صحيح');
    expect(e.kind).toBe('server');
  });

  it('detects network failures', () => {
    expect(toApiError(new TypeError('Failed to fetch')).kind).toBe('network');
  });
});

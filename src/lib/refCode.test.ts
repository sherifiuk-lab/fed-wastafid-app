import { describe, expect, it } from 'vitest';
import { decodeRefCode, encodeRefCode } from './refCode';

describe('referral code (base36)', () => {
  it('matches the legacy encoding parseInt(phone,10).toString(36)', () => {
    expect(encodeRefCode('01012345678')).toBe((1012345678).toString(36));
    expect(encodeRefCode('01012345678')).toBe('gqq2xa');
  });

  it('round-trips every prefix', () => {
    for (const phone of ['01000000000', '01199999999', '01212345678', '01587654321']) {
      expect(decodeRefCode(encodeRefCode(phone))).toBe(phone);
    }
  });

  it('accepts a plain local number', () => {
    expect(decodeRefCode('01012345678')).toBe('01012345678');
  });

  it('is case-insensitive', () => {
    expect(decodeRefCode('GQQ2XA')).toBe('01012345678');
  });

  it.each([null, '', 'abc', 'zzzzzzzzz', '!!!!!', '1'])('rejects %s', (code) => {
    expect(decodeRefCode(code)).toBeNull();
  });
});

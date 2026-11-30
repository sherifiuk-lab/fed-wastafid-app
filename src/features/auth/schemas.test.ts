import { describe, expect, it } from 'vitest';
import { changePinSchema, loginSchema, signupSchema } from './schemas';

const valid = {
  name: ' منى علي ',
  phone: '+20 101 234 5678',
  governorate: 'الجيزة',
  pin: '١٢٣٤',
  confirm: '1234',
};

describe('signupSchema', () => {
  it('normalizes phone, digits and name', () => {
    expect(signupSchema.parse(valid)).toEqual({
      name: 'منى علي',
      phone: '01012345678',
      governorate: 'الجيزة',
      pin: '1234',
      confirm: '1234',
    });
  });

  it('requires a governorate', () => {
    const r = signupSchema.safeParse({ ...valid, governorate: '' });
    expect(r.error?.issues.map((i) => i.message)).toContain('auth.validation.governorate');
  });

  it('requires a 4-digit PIN and a matching confirmation', () => {
    expect(signupSchema.safeParse({ ...valid, pin: '123456', confirm: '123456' }).success).toBe(
      false,
    );
    const r = signupSchema.safeParse({ ...valid, confirm: '4321' });
    expect(r.error?.issues[0]).toMatchObject({
      path: ['confirm'],
      message: 'auth.validation.pinMismatch',
    });
  });

  it('rejects a non-Egyptian number', () => {
    const r = signupSchema.safeParse({ ...valid, phone: '07440454592' });
    expect(r.error?.issues[0]?.message).toBe('auth.validation.phone');
  });
});

describe('loginSchema', () => {
  it('accepts the 6-digit PINs the old app allowed', () => {
    expect(loginSchema.parse({ phone: '01112345678', pin: '123456' }).pin).toBe('123456');
  });
});

describe('changePinSchema', () => {
  it('needs the current PIN and a new 4-digit one', () => {
    expect(changePinSchema.safeParse({ current: '12', pin: '1111', confirm: '1111' }).success).toBe(
      false,
    );
    expect(
      changePinSchema.safeParse({ current: '123456', pin: '1111', confirm: '1111' }).success,
    ).toBe(true);
  });
});

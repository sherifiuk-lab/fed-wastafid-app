import { describe, expect, it } from 'vitest';
import { maskPhone, normalizeEgyptianPhone, toLatinDigits, toWhatsAppNumber } from './phone';

describe('normalizeEgyptianPhone', () => {
  it.each([
    ['01012345678', '01012345678'],
    ['٠١٠١٢٣٤٥٦٧٨', '01012345678'],
    ['+20 101 234 5678', '01012345678'],
    ['00201112345678', '01112345678'],
    ['201212345678', '01212345678'],
    ['1512345678', '01512345678'],
    ['010-1234-5678', '01012345678'],
  ])('%s -> %s', (input, expected) => {
    expect(normalizeEgyptianPhone(input)).toBe(expected);
  });

  it.each(['', '0101234567', '01312345678', '0201234567', '+44 7440 454592', 'abc'])(
    'rejects %s',
    (input) => {
      expect(normalizeEgyptianPhone(input)).toBeNull();
    },
  );
});

describe('helpers', () => {
  it('converts Arabic-Indic and Persian digits', () => {
    expect(toLatinDigits('٠١٢٣۴۵')).toBe('012345');
  });
  it('builds the WhatsApp international number', () => {
    expect(toWhatsAppNumber('01012345678')).toBe('201012345678');
  });
  it('masks like the server', () => {
    expect(maskPhone('01012345233')).toBe('010•••••233');
  });
});

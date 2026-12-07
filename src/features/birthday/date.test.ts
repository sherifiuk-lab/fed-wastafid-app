import { describe, expect, it } from 'vitest';
import { isValidBirthday, monthName } from './date';

describe('birthday date', () => {
  it('accepts real dates and 29 February without a year', () => {
    expect(isValidBirthday(14, 11, null, 2026)).toBe(true);
    expect(isValidBirthday(29, 2, null, 2026)).toBe(true);
  });

  it('rejects dates that do not exist', () => {
    expect(isValidBirthday(31, 4, null, 2026)).toBe(false);
    expect(isValidBirthday(30, 2, null, 2026)).toBe(false);
    expect(isValidBirthday(1, 13, null, 2026)).toBe(false);
  });

  it('checks the year against the date and the calendar', () => {
    expect(isValidBirthday(29, 2, 1996, 2026)).toBe(true);
    expect(isValidBirthday(29, 2, 1995, 2026)).toBe(false);
    expect(isValidBirthday(1, 1, 1899, 2026)).toBe(false);
    expect(isValidBirthday(1, 1, 2027, 2026)).toBe(false);
  });

  it('names the months', () => {
    expect(monthName(11)).toBe('نوفمبر');
    expect(monthName(13)).toBe('');
  });
});

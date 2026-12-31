import { expect, test } from 'vitest';
import { hide, isHidden } from './hide';

test('closing hides it for the day; three days running, for a week', () => {
  const one = hide(null, '2026-12-30');
  expect(isHidden(one, '2026-12-30')).toBe(true);
  expect(isHidden(one, '2026-12-31')).toBe(false);
  const two = hide(one, '2026-12-31');
  expect(isHidden(two, '2027-01-01')).toBe(false);
  const three = hide(two, '2027-01-01');
  expect(isHidden(three, '2027-01-07')).toBe(true);
  expect(isHidden(three, '2027-01-08')).toBe(false);
  // A day between: counted from one again.
  expect(hide(one, '2027-01-02').until).toBe('2027-01-02');
  expect(isHidden(null, '2027-01-02')).toBe(false);
});

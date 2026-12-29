import { expect, test } from 'vitest';
import { newReactions, swipeOf } from './reactions';

test('only what others sent floats again, not my own', () => {
  expect(newReactions({ heart: 5 }, { heart: 12, fire: 2 }, { heart: 4 })).toEqual([
    { kind: 'heart', n: 3 },
    { kind: 'fire', n: 2 },
  ]);
  expect(newReactions({ heart: 5 }, { heart: 5 }, { heart: 3 })).toEqual([]);
});

test('a swipe is a clear sideways move only', () => {
  expect(swipeOf(90, 10)).toBe('hide');
  expect(swipeOf(-90, 10)).toBe('show');
  expect(swipeOf(30, 0)).toBeNull();
  expect(swipeOf(90, 80)).toBeNull();
});

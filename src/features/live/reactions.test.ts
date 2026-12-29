import { expect, test } from 'vitest';
import { newReactions } from './reactions';

test('only what others sent floats again, not my own', () => {
  expect(newReactions({ heart: 5 }, { heart: 12, fire: 2 }, { heart: 4 })).toEqual([
    { kind: 'heart', n: 3 },
    { kind: 'fire', n: 2 },
  ]);
  expect(newReactions({ heart: 5 }, { heart: 5 }, { heart: 3 })).toEqual([]);
});

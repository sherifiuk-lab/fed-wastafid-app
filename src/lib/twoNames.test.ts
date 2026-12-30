import { expect, test } from 'vitest';
import { twoNames } from './twoNames';

test.each([
  ['منى علي حسن محمود', 'منى علي'],
  ['  منى   علي ', 'منى علي'],
  ['منى', 'منى'],
  ['', ''],
  ['عبد الرحمن محمد علي', 'عبد الرحمن محمد'],
  ['محمد عبد الله حسن', 'محمد عبد الله'],
  ['محمد عبد', 'محمد عبد'],
])('%s', (name, short) => {
  expect(twoNames(name)).toBe(short);
});

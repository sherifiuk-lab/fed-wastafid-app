import { readFileSync } from 'node:fs';
import { beforeEach, expect, test } from 'vitest';
import { FONT_KEY, FONTS, SIZE_KEY, useTextLook } from './textLook';

beforeEach(() => {
  useTextLook.getState().setFont('app');
  useTextLook.getState().setSize('m');
});

test('the typeface and size are painted and remembered; the usual ones leave no mark', () => {
  const root = document.documentElement;
  expect(root.dataset.font).toBeUndefined();
  expect(root.dataset.size).toBeUndefined();
  useTextLook.getState().setFont('cairo');
  useTextLook.getState().setSize('l');
  expect(root.dataset.font).toBe('cairo');
  expect(root.dataset.size).toBe('l');
  expect(localStorage.getItem(FONT_KEY)).toBe('cairo');
  expect(localStorage.getItem(SIZE_KEY)).toBe('l');
  useTextLook.getState().setFont('app');
  expect(root.dataset.font).toBeUndefined();
});

test('every typeface on the list has its style', () => {
  const css = readFileSync('src/styles/fonts.css', 'utf8');
  for (const f of FONTS) if (f !== 'app') expect(css).toContain(`[data-font='${f}']`);
});

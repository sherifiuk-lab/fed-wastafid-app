import { beforeEach, describe, expect, it } from 'vitest';
import { lookOf, THEME_KEY, useTheme } from './theme';

describe('theme', () => {
  beforeEach(() => {
    localStorage.clear();
  });
  it('«وضع الجهاز» follows the phone; the others do not', () => {
    expect(lookOf('device', true)).toBe('dark');
    expect(lookOf('device', false)).toBe('light');
    expect(lookOf('basic', true)).toBe('basic');
    expect(lookOf('light', true)).toBe('light');
  });
  it('paints the page and is remembered', () => {
    expect(useTheme.getState().theme).toBe('basic');
    useTheme.getState().setTheme('light');
    expect(document.documentElement.dataset.theme).toBe('light');
    expect(localStorage.getItem(THEME_KEY)).toBe('light');
  });
});

import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useVisibleBox } from './useLive';

class View extends EventTarget {
  scale = 1;
  offsetTop = 0;
  height = 800;
}
let vv: View;
let field: HTMLInputElement;
beforeEach(() => {
  vi.useFakeTimers();
  vv = new View();
  vi.stubGlobal('visualViewport', vv);
  field = document.body.appendChild(document.createElement('input'));
});
afterEach(() => {
  field.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
const resize = (to: Partial<View>) => {
  act(() => {
    Object.assign(vv, to);
    vv.dispatchEvent(new Event('resize'));
  });
};

it('follows the keyboard, and gives the whole screen back after it even when the page stayed zoomed', () => {
  const { result } = renderHook(() => useVisibleBox());
  expect(result.current).toEqual({ top: 0, height: undefined });
  field.focus();
  resize({ height: 420, offsetTop: 60, scale: 1.07 });
  expect(result.current).toEqual({ top: 60, height: 420 });
  // The iPhone stays zoomed and never says the keyboard went.
  act(() => {
    field.blur();
    vi.advanceTimersByTime(400);
  });
  expect(result.current).toEqual({ top: 0, height: undefined });
});

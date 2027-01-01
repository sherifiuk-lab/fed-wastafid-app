import { describe, expect, it } from 'vitest';
import { moveArea, pixelsOf, pullArea } from './area';

const box = { x: 0.2, y: 0.2, w: 0.5, h: 0.5 };

describe('the chosen part of the screen', () => {
  it('moves, and stops at the edges', () => {
    const near = moveArea(box, 0.1, -0.1);
    expect(near.x).toBeCloseTo(0.3);
    expect(near.y).toBeCloseTo(0.1);
    expect(moveArea(box, 5, -5)).toEqual({ x: 0.5, y: 0, w: 0.5, h: 0.5 });
  });

  it('grows from any corner while the other one stays', () => {
    const wide = pullArea(box, { left: false, top: false }, 5, 5);
    expect(wide).toEqual({ x: 0.2, y: 0.2, w: 0.8, h: 0.8 });
    const back = pullArea(box, { left: true, top: true }, -5, -5);
    expect([back.x, back.y]).toEqual([0, 0]);
    expect(back.w).toBeCloseTo(0.7);
    expect(back.h).toBeCloseTo(0.7);
  });

  it('never gets too small to see', () => {
    const tiny = pullArea(box, { left: true, top: false }, 5, -5);
    expect(tiny.w).toBeCloseTo(0.1);
    expect(tiny.h).toBeCloseTo(0.1);
    expect(tiny.x + tiny.w).toBeCloseTo(0.7);
  });

  it('is even pixels, inside the picture', () => {
    const p = pixelsOf({ x: 0.333, y: 0.1, w: 0.667, h: 0.9 }, 1919, 1079);
    for (const n of Object.values(p)) expect(n % 2).toBe(0);
    expect(p.x + p.width).toBeLessThanOrEqual(1919);
    expect(p.y + p.height).toBeLessThanOrEqual(1079);
  });
});

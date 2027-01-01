import { describe, expect, it } from 'vitest';
import { BUBBLE, bubbleBox, moveBubble, sizeBubble } from './bubble';

describe('the face over the screen', () => {
  it('follows the finger and stays whole inside', () => {
    const from = bubbleBox(BUBBLE, 1000, 500);
    const to = bubbleBox(moveBubble(BUBBLE, -200, 50, 1000, 500), 1000, 500);
    expect(to.x).toBeCloseTo(from.x - 200);
    expect(to.y).toBeCloseTo(from.y + 50);
    expect(moveBubble(BUBBLE, 5000, -5000, 1000, 500)).toMatchObject({ x: 1, y: 0 });
  });

  it('grows around its middle, inside the edges', () => {
    const b = { ...BUBBLE, x: 0.5, y: 0.5 };
    expect(sizeBubble(b, 0.4, 1000, 500)).toMatchObject({ x: 0.5, y: 0.5, size: 0.4 });
    const corner = sizeBubble({ ...b, x: 1, y: 1 }, 9, 1000, 500);
    const box = bubbleBox(corner, 1000, 500);
    expect(box.side).toBe(250);
    expect(box.x + box.side).toBeLessThanOrEqual(1000);
    expect(box.y + box.side).toBeLessThanOrEqual(500);
  });
});

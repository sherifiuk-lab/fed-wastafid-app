/** The host's own face over the screen they share, and where it is. */
export interface Bubble {
  shape: 'circle' | 'square';
  /** Its side, as a part of the shorter side of the picture. */
  size: number;
  /** 0 is one edge and 1 the other, so it is always whole inside any picture. */
  x: number;
  y: number;
}

export const BUBBLE: Bubble = { shape: 'circle', size: 0.3, x: 0.95, y: 0.2 };
export const SMALLEST = 0.15;
export const BIGGEST = 0.5;

const part = (n: number) => Math.min(1, Math.max(0, n));

/** In pixels of a picture this big. */
export function bubbleBox(b: Bubble, width: number, height: number) {
  const side = b.size * Math.min(width, height);
  return { x: b.x * (width - side), y: b.y * (height - side), side };
}

/** Moved by this many pixels in a picture this big. */
export function moveBubble(
  b: Bubble,
  dx: number,
  dy: number,
  width: number,
  height: number,
): Bubble {
  const { side } = bubbleBox(b, width, height);
  // A square picture full of it has nowhere to go.
  const to = (at: number, by: number, room: number) => (room > 0 ? part(at + by / room) : at);
  return { ...b, x: to(b.x, dx, width - side), y: to(b.y, dy, height - side) };
}

/** Another size, around the same middle as far as the edges let it. */
export function sizeBubble(b: Bubble, size: number, width: number, height: number): Bubble {
  const was = bubbleBox(b, width, height);
  const next = { ...b, size: Math.min(BIGGEST, Math.max(SMALLEST, size)) };
  const now = bubbleBox(next, width, height);
  const by = (was.side - now.side) / 2;
  return moveBubble(next, was.x + by - now.x, was.y + by - now.y, width, height);
}

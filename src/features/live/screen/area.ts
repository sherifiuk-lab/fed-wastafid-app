/** The part of the shared screen that goes out, as parts (0 to 1) of its width and height. */
export interface Area {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Smaller than this nobody can read. */
const LEAST = 0.1;

const between = (n: number, low: number, high: number) => Math.min(high, Math.max(low, n));

/** The same box somewhere else; it stops at the edges. */
export function moveArea(a: Area, dx: number, dy: number): Area {
  return { ...a, x: between(a.x + dx, 0, 1 - a.w), y: between(a.y + dy, 0, 1 - a.h) };
}

/** Which sides a corner pulls: start or end of each direction. */
export interface Corner {
  left: boolean;
  top: boolean;
}

/** Pulls one corner; the one across from it stays where it is. */
export function pullArea(a: Area, corner: Corner, dx: number, dy: number): Area {
  const right = a.x + a.w;
  const bottom = a.y + a.h;
  const x = corner.left ? between(a.x + dx, 0, right - LEAST) : a.x;
  const y = corner.top ? between(a.y + dy, 0, bottom - LEAST) : a.y;
  return {
    x,
    y,
    w: corner.left ? right - x : between(a.w + dx, LEAST, 1 - a.x),
    h: corner.top ? bottom - y : between(a.h + dy, LEAST, 1 - a.y),
  };
}

/** In pixels of a picture this big. Even numbers: video keeps its colours in blocks of two. */
export function pixelsOf(a: Area, width: number, height: number) {
  const even = (n: number) => 2 * Math.floor(n / 2);
  const near = (n: number) => 2 * Math.round(n / 2);
  const x = near(a.x * width);
  const y = near(a.y * height);
  return {
    x,
    y,
    width: Math.max(2, Math.min(near(a.w * width), even(width - x))),
    height: Math.max(2, Math.min(near(a.h * height), even(height - y))),
  };
}

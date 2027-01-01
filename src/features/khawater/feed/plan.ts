/** Where a video of the feed is on the screen, in px. */
export interface Spot {
  top: number;
  height: number;
}

/** How many videos after this one are made ready, and how many before it are kept. */
export const AHEAD = 4;
export const BEHIND = 2;
const SEEN = 0.6;

/** The video that plays: most of it is on screen, and it is the nearest to the middle. -1: none. */
export function pickActive(spots: Spot[], top: number, bottom: number): number {
  const middle = (top + bottom) / 2;
  let best = -1;
  let nearest = Infinity;
  spots.forEach((s, i) => {
    const shown = Math.min(s.top + s.height, bottom) - Math.max(s.top, top);
    const whole = Math.min(s.height, bottom - top);
    if (whole <= 0 || shown / whole < SEEN) return;
    const far = Math.abs(s.top + s.height / 2 - middle);
    if (far < nearest) {
      nearest = far;
      best = i;
    }
  });
  return best;
}

/** The videos that get a player, the most urgent first. */
export function windowOf(spots: Spot[], active: number, middle: number, dir: 1 | -1): number[] {
  const below = spots.findIndex((s) => s.top + s.height / 2 >= middle);
  // Between two videos: from the next one in the way the finger goes.
  const at =
    active >= 0
      ? active
      : dir > 0
        ? below < 0
          ? spots.length
          : below
        : below < 0
          ? spots.length - 1
          : below - 1;
  const order = [at];
  for (let n = 1; n <= AHEAD; n++) order.push(at + n * dir);
  for (let n = 1; n <= BEHIND; n++) order.push(at - n * dir);
  return order.filter((i) => i >= 0 && i < spots.length);
}

export type Net = 'fast' | 'slow' | 'saving';

/** The connection, where the browser tells (an iPhone does not: fast). */
export function netOf(c?: { saveData?: boolean; effectiveType?: string }): Net {
  if (c?.saveData) return 'saving';
  return c?.effectiveType && c.effectiveType !== '4g' ? 'slow' : 'fast';
}

/**
 * How much of a video to fetch. `rank`: 0 plays, 1 to 4 come next, the rest were passed. The one
 * that plays goes first: the others wait until it has enough (`going`).
 */
export function preloadOf(rank: number, net: Net, going: boolean): 'auto' | 'metadata' | 'none' {
  if (rank === 0) return 'auto';
  if (rank > AHEAD) return 'metadata';
  if (net === 'saving') return rank === 1 ? 'metadata' : 'none';
  if (!going) return 'metadata';
  return net === 'fast' || rank === 1 ? 'auto' : 'metadata';
}

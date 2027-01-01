import { STORY_VIDEO_MAX_MS } from '../stories/media';

/** The part of a video to publish, in seconds. */
export interface Trim {
  start: number;
  end: number;
}

export const MAX_PART = STORY_VIDEO_MAX_MS / 1000;
export const MIN_PART = 1;

const clamp = (n: number, lo: number, hi: number) => Math.min(Math.max(n, lo), Math.max(lo, hi));

export const firstTrim = (duration: number): Trim => ({
  start: 0,
  end: Math.min(duration, MAX_PART),
});

/**
 * Moves one end of the part, or all of it (`both`, `to` is its new start). An end that would make it
 * longer than a minute pulls the other one along, like WhatsApp.
 */
export function moveTrim(t: Trim, what: keyof Trim | 'both', to: number, duration: number): Trim {
  const min = Math.min(MIN_PART, duration);
  if (what === 'both') {
    const length = t.end - t.start;
    const start = clamp(to, 0, duration - length);
    return { start, end: start + length };
  }
  if (what === 'start') {
    const start = clamp(to, 0, duration - min);
    return { start, end: clamp(t.end, start + min, Math.min(duration, start + MAX_PART)) };
  }
  const end = clamp(to, min, duration);
  return { start: clamp(t.start, Math.max(0, end - MAX_PART), end - min), end };
}

export const isWhole = (t: Trim, duration: number): boolean =>
  t.start < 0.05 && t.end > duration - 0.05;

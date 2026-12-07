/** No touch, scroll or key for this long: the screen is probably just left on. */
export const IDLE_LIMIT_MS = 60_000;
/** Seconds of use collected before they are sent. */
export const FLUSH_EVERY_S = 300;
/** The server credits at most this much per ping. */
export const MAX_BATCH_S = 360;
/** Unsent seconds kept at most (offline for a long time). */
export const MAX_PENDING_S = 3600;
/** Smaller batches are not worth a request. */
export const MIN_BATCH_S = 5;

/** A second counts only while the app is on screen and the member did something lately. */
export function isActive(visible: boolean, lastActivityMs: number, nowMs: number): boolean {
  return visible && nowMs - lastActivityMs <= IDLE_LIMIT_MS;
}

/** What to send now and what stays for the next ping. */
export function takeBatch(pending: number): { send: number; rest: number } {
  const send = Math.min(Math.max(0, Math.floor(pending)), MAX_BATCH_S);
  return { send, rest: Math.max(0, Math.floor(pending) - send) };
}

export function wholeMinutes(seconds: number): number {
  return Math.floor(Math.max(0, seconds) / 60);
}

/** 0..100 for the progress bar. */
export function percent(seconds: number, required: number): number {
  if (required <= 0) return 0;
  return Math.min(100, Math.round((Math.max(0, seconds) / required) * 100));
}

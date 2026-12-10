/** No touch, scroll or key for this long: stop counting (the screen is just left on). */
export const IDLE_LIMIT_MS = 120_000;
/** Send every this many seconds of use. */
export const FLUSH_EVERY_S = 120;
/** The server credits at most this much per ping. */
export const MAX_BATCH_S = 360;
/** Unsent seconds kept at most. */
export const MAX_PENDING_S = 1800;
export const MIN_BATCH_S = 5;

export interface Pending {
  app: number;
  ad: number;
}

/** One second of the app: counts only on screen, with a touch in the last 2 minutes. */
export function tick(
  p: Pending,
  o: { visible: boolean; lastTouchMs: number; nowMs: number; ad: boolean },
): Pending {
  if (!o.visible || o.nowMs - o.lastTouchMs > IDLE_LIMIT_MS) return p;
  return {
    app: Math.min(MAX_PENDING_S, p.app + 1),
    ad: Math.min(MAX_PENDING_S, p.ad + (o.ad ? 1 : 0)),
  };
}

/** What to send now (ad time is part of the app time) and what stays for the next ping. */
export function batch(p: Pending): { send: Pending; rest: Pending } {
  const app = Math.min(Math.floor(p.app), MAX_BATCH_S);
  const ad = Math.min(Math.floor(p.ad), app);
  return { send: { app, ad }, rest: { app: p.app - app, ad: Math.max(0, p.ad - ad) } };
}

/** «3 س 20 د» style split. */
export function hm(seconds: number): { h: number; m: number } {
  const total = Math.floor(Math.max(0, seconds) / 60);
  return { h: Math.floor(total / 60), m: total % 60 };
}

/** 0..100 toward a goal. */
export function pct(value: number, goal: number): number {
  if (goal <= 0) return 100;
  return Math.min(100, Math.round((Math.max(0, value) / goal) * 100));
}

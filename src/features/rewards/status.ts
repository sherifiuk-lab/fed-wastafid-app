import type { DrawItem } from '@/api/draws';

/** A counting round whose time has passed is being drawn right now. */
export const isDrawing = (item: DrawItem, now: number) =>
  item.status === 'counting' && Boolean(item.drawAt) && Date.parse(item.drawAt ?? '') <= now;

/** «اكتمل العدد»: its countdown runs and it takes no one else. */
export const isFull = (item: DrawItem, now: number) =>
  item.status === 'counting' && !item.takes && !isDrawing(item, now);

export const canJoin = (item: DrawItem, now: number) =>
  !item.meJoined &&
  item.takes &&
  (item.status === 'open' || (item.status === 'counting' && !isDrawing(item, now)));

/** The draw to open when none is chosen: mine in progress, then a live countdown, then a result. */
export function pickDefault(items: readonly DrawItem[]): DrawItem | undefined {
  return (
    items.find((i) => i.meJoined && i.status !== 'drawn') ??
    items.find((i) => i.status === 'counting') ??
    items.find((i) => i.status === 'drawn') ??
    items[0]
  );
}

import { useState } from 'react';

interface Row {
  id: string;
  following: boolean;
  follows_me: boolean;
  me?: boolean;
}

/** «رد المتابعة» first, then people I don't follow yet, then people I follow, me last. */
export function followRank(r: Row): number {
  if (r.me) return 3;
  if (r.following) return 2;
  return r.follows_me ? 0 : 1;
}

/** New rows go after the ones already placed, the people I can act on first. */
export function placeRows(placed: string[], rows: Row[]): string[] {
  const known = new Set(placed);
  const fresh = rows.filter((r) => !known.has(r.id));
  if (fresh.length === 0) return placed;
  // Stable sort: inside each group the server's order (newest first) stays.
  return [...placed, ...fresh.sort((a, b) => followRank(a) - followRank(b)).map((r) => r.id)];
}

/**
 * The list with the people I can act on at the top. Each row keeps the place it got when it
 * first showed up, so following someone doesn't make the list jump under my finger.
 * `key` starts a new order (another member's page / another list).
 */
export function useActionableFirst<T extends Row>(rows: T[], key: string): T[] {
  const [state, setState] = useState<{ key: string; ids: string[] }>({ key, ids: [] });
  const before = state.key === key ? state.ids : [];
  const ids = placeRows(before, rows);
  if (ids !== before || state.key !== key) setState({ key, ids });
  const at = new Map(ids.map((id, i) => [id, i]));
  return [...rows].sort((a, b) => (at.get(a.id) ?? 0) - (at.get(b.id) ?? 0));
}

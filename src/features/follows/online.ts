import { create } from 'zustand';

/**
 * Members using the app right now (the last 5 minutes), as the server lets this member see them.
 * Filled by the one time ping (activity_ping_v2 → online) every couple of minutes; empty for
 * visitors without an account and for members who switched «أظهر إني أونلاين» off.
 */
export const useOnline = create<{ ids: ReadonlySet<string> }>()(() => ({ ids: new Set() }));

export function setOnlineIds(ids: readonly string[]) {
  useOnline.setState({ ids: new Set(ids) });
}

/** True while this member (by id) is online. */
export const useIsOnline = (id: string | null | undefined) =>
  useOnline((s) => Boolean(id && s.ids.has(id)));

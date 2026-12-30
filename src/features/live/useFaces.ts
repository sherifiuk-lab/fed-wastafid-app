import { useMemo } from 'react';
import type { LiveState } from '@/api/live';
import { useSession } from '@/state/session';

/** The photos this page already has, by member: a comment itself comes with a name only. */
export function useFaces(
  state: LiveState | null,
  host?: { id: string; avatar: string },
): ReadonlyMap<string, string> {
  const me = useSession((s) => s.account?.avatar ?? '');
  const fans = state?.fans;
  const speakers = state?.speakers;
  return useMemo(() => {
    const all = new Map<string, string>();
    for (const p of [...(fans ?? []), ...(speakers ?? [])])
      if (p.avatar || p.mine) all.set(p.id, p.avatar || me);
    if (host?.avatar) all.set(host.id, host.avatar);
    return all;
  }, [fans, speakers, host, me]);
}

import { create } from 'zustand';
import { getSupabase } from '@/api/client';
import { getDeviceId } from '@/lib/device';

/** How many devices have the app open right now (Supabase Realtime Presence). */
export const useOnline = create<{ count: number | null }>()(() => ({ count: null }));

/** The parts of a Realtime channel this module uses (so tests can pass a fake). */
export interface PresenceChannel {
  on(type: 'presence', filter: { event: 'sync' }, callback: () => void): PresenceChannel;
  subscribe(callback?: (status: string) => void): PresenceChannel;
  presenceState(): Record<string, unknown>;
  track(payload: Record<string, unknown>): Promise<unknown>;
  untrack(): Promise<unknown>;
}

export interface PresenceClient {
  channel(name: string, opts: { config: { presence: { key: string } } }): PresenceChannel;
}

/**
 * Joins the shared «online» channel keyed by device (several tabs on one phone count once),
 * and leaves it while the app is in the background. Returns a stop function.
 */
export function startPresence(client?: PresenceClient): () => void {
  let supabase: PresenceClient;
  try {
    supabase = client ?? getSupabase();
  } catch {
    return () => undefined;
  }
  const channel = supabase.channel('online', {
    config: { presence: { key: getDeviceId() } },
  });
  let joined = false;
  const announce = () => {
    if (joined && !document.hidden) void channel.track({ at: Date.now() }).catch(() => undefined);
    else if (joined) void channel.untrack().catch(() => undefined);
  };
  channel
    .on('presence', { event: 'sync' }, () => {
      useOnline.setState({ count: Object.keys(channel.presenceState()).length });
    })
    .subscribe((status) => {
      joined = status === 'SUBSCRIBED';
      announce();
    });
  document.addEventListener('visibilitychange', announce);
  return () => {
    document.removeEventListener('visibilitychange', announce);
    void channel.untrack().catch(() => undefined);
  };
}

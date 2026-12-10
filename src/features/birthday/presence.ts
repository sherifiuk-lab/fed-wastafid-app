import { useEffect } from 'react';
import { create } from 'zustand';
import type { PresencePing } from '@/api/birthday';
import { useSession } from '@/state/session';
import { useMyBirthday } from './queries';

interface PresenceState {
  /** Seconds today as the server last said. */
  base: number | null;
  /** Seconds used since, not yet sent (the one time counter's, see levels/tracker). */
  pending: number;
  required: number;
  counted: boolean;
  streak: number;
  /** Set when the server will not count this device (another member used it today). */
  blocked: boolean;
}

const INITIAL: PresenceState = {
  base: null,
  pending: 0,
  required: 1800,
  counted: false,
  streak: 0,
  blocked: false,
};

export const usePresence = create<PresenceState>()(() => INITIAL);

/** Forget today's numbers: another member (or nobody) is signed in now. */
export function resetPresence() {
  usePresence.setState(INITIAL);
}

/** Seconds to show on the bar: what the server knows plus what was used since. */
export const selectSeconds = (s: PresenceState) => (s.base ?? 0) + s.pending;

/**
 * «ميلادي»'s part of the one time ping (activity_ping_v2, sent by the level tracker). Returns
 * true when today was just counted, so the caller can say so. A member without a birthday
 * (or with «ميلادي» off) gets `ok: false` and nothing changes.
 */
export function applyPresencePing(r: PresencePing | null): boolean {
  if (!r) return false;
  if (!r.ok) {
    if (r.reason === 'device') usePresence.setState({ blocked: true });
    return false;
  }
  usePresence.setState((s) => ({
    base: r.seconds ?? s.base,
    required: r.required ?? s.required,
    counted: r.counted ?? s.counted,
    streak: r.streak ?? s.streak,
    blocked: false,
  }));
  return Boolean(r.newly);
}

/**
 * Keeps the «ميلادي» bar in step with the server. The time itself is counted once, by the level
 * tracker, and sent with activity_ping_v2 (refinement item 3: one counter).
 */
export function usePresenceSync() {
  const phone = useSession((s) => s.account?.phone);
  const { data } = useMyBirthday();

  // Whoever signs in next must not see the previous member's seconds.
  useEffect(() => {
    resetPresence();
  }, [phone]);

  useEffect(() => {
    if (!data?.set) return;
    usePresence.setState((s) => ({
      base: Math.max(s.base ?? 0, data.seconds),
      required: data.required,
      counted: s.counted || data.counted,
      streak: Math.max(s.streak, data.streak),
    }));
  }, [data]);
}

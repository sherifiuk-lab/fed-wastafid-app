import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { create } from 'zustand';
import { pingPresence } from '@/api/birthday';
import { toast } from '@/components/ui/toast';
import { queryKeys } from '@/features/account/queries';
import { storage } from '@/lib/storage';
import { useSession } from '@/state/session';
import { FLUSH_EVERY_S, isActive, MAX_PENDING_S, MIN_BATCH_S, takeBatch } from './presenceMath';
import { useMyBirthday } from './queries';

interface PresenceState {
  /** Seconds today as the server last said. */
  base: number | null;
  /** Seconds used since, not yet sent. */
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

const PENDING_KEY = 'fw_presence_pending';

async function readPending(phone: string): Promise<number> {
  const saved = await storage.get<{ phone?: string; seconds?: number }>(PENDING_KEY);
  return saved?.phone === phone && typeof saved.seconds === 'number'
    ? Math.min(MAX_PENDING_S, Math.max(0, saved.seconds))
    : 0;
}

function writePending(phone: string, seconds: number) {
  void storage.set(PENDING_KEY, { phone, seconds });
}

let inFlight = false;

/**
 * Counts the seconds the member really uses the app (visible, with a touch or scroll in the last
 * minute) and sends them every few minutes. The server decides what counts (HANDOFF §0 rule 2).
 * Only members who registered a birthday are tracked, so everyone else costs nothing.
 */
export function usePresenceTracker() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const phone = useSession((s) => s.account?.phone);
  const { data } = useMyBirthday();
  const enabled = Boolean(phone && data?.set && data.enabled);

  // Whoever signs in next must not see (or send) the previous member's seconds.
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

  useEffect(() => {
    if (!enabled || !phone) return;
    let last = Date.now();
    const mark = () => {
      last = Date.now();
    };
    const events = ['pointerdown', 'keydown', 'scroll', 'touchstart'] as const;
    events.forEach((e) => {
      window.addEventListener(e, mark, { passive: true, capture: true });
    });

    const flush = async () => {
      const { pending } = usePresence.getState();
      if (inFlight || pending < MIN_BATCH_S) return;
      const { send } = takeBatch(pending);
      inFlight = true;
      try {
        const r = await pingPresence(phone, send);
        if (!r.ok) {
          // The server will not count this device today: stop collecting and say so.
          usePresence.setState({ pending: 0, blocked: r.reason === 'device' });
          writePending(phone, 0);
          return;
        }
        usePresence.setState((s) => ({
          base: r.seconds ?? s.base,
          pending: Math.max(0, s.pending - send),
          required: r.required ?? s.required,
          counted: r.counted ?? s.counted,
          streak: r.streak ?? s.streak,
          blocked: false,
        }));
        writePending(phone, usePresence.getState().pending);
        if (r.newly) {
          toast(
            r.awarded
              ? t('birthday.dayCounted', { points: r.awarded })
              : t('birthday.dayCountedNoPoints'),
          );
          void queryClient.invalidateQueries({ queryKey: queryKeys.points(phone) });
        }
      } catch {
        // Offline or a server hiccup: keep the seconds for the next try.
      } finally {
        inFlight = false;
      }
    };

    let cancelled = false;
    void readPending(phone).then((saved) => {
      if (cancelled || saved <= 0) return;
      usePresence.setState((s) => ({
        pending: Math.min(MAX_PENDING_S, Math.max(s.pending, saved)),
      }));
    });

    const tick = window.setInterval(() => {
      if (!isActive(document.visibilityState === 'visible', last, Date.now())) return;
      usePresence.setState((s) => ({ pending: Math.min(MAX_PENDING_S, s.pending + 1) }));
      const { pending } = usePresence.getState();
      if (pending % 30 === 0) writePending(phone, pending);
      if (pending >= FLUSH_EVERY_S) void flush();
    }, 1000);

    const onHide = () => {
      if (document.visibilityState === 'hidden') void flush();
    };
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', onHide);

    return () => {
      cancelled = true;
      window.clearInterval(tick);
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', onHide);
      events.forEach((e) => {
        window.removeEventListener(e, mark, { capture: true });
      });
      writePending(phone, usePresence.getState().pending);
    };
  }, [enabled, phone, queryClient, t]);
}

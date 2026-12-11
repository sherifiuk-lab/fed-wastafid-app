import { useQueryClient } from '@tanstack/react-query';
import type { MyLevel } from '@/api/levels';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { create } from 'zustand';
import { pingActivity } from '@/api/levels';
import { toast } from '@/components/ui/toast';
import { queryKeys } from '@/features/account/queries';
import { applyPresencePing, usePresence } from '@/features/birthday/presence';
import { setOnlineIds } from '@/features/follows/online';
import { walletKey } from '@/features/wallet/queries';
import { getDeviceId } from '@/lib/device';
import { storage } from '@/lib/storage';
import { useSession } from '@/state/session';
import { watchingAd } from './adWatch';
import {
  batch,
  FLUSH_EVERY_S,
  liveSeconds,
  MAX_PENDING_S,
  MIN_BATCH_S,
  tick,
  type Pending,
} from './trackerMath';

interface LevelLive {
  pending: Pending;
  /** Why the server does not count this device ('device', 'other_device'), if it said so. */
  blocked: string | null;
  until: string | null;
  /** True while this second is being counted (on screen, touched lately): the clocks tick. */
  counting: boolean;
}

export const useLevelLive = create<LevelLive>()(() => ({
  pending: { app: 0, ad: 0 },
  blocked: null,
  until: null,
  counting: false,
}));

export const levelKey = (phone: string) => ['my-level', phone] as const;

/**
 * Seconds counted on this device and not sent yet, as the level will take them (`level` counts
 * an ad second twice). Read from memory only: no request, so a clock can tick every second.
 */
export function useLiveSeconds(): { app: number; ad: number; level: number; counting: boolean } {
  const queryClient = useQueryClient();
  const phone = useSession((s) => s.account?.phone);
  const pending = useLevelLive((s) => s.pending);
  const counting = useLevelLive((s) => s.counting);
  const d = queryClient.getQueryData<MyLevel>(levelKey(phone ?? ''));
  if (d && !d.enabled) return { app: 0, ad: 0, level: 0, counting: false };
  const x = liveSeconds(pending, d?.today, d ? { app: d.app_cap, ad: d.ad_cap } : undefined);
  return { ...x, level: x.app + x.ad, counting: counting && x.app > 0 };
}

const PENDING_KEY = 'fw_level_pending';
let inFlight = false;

/**
 * The one time counter (refinement item 3): counts the seconds the member really uses the app
 * (on screen, a touch in the last 2 minutes) and the part of them with an ad on screen, and sends
 * them every 2 minutes with activity_ping_v2. The server checks them against the clock, the daily
 * caps and the device (HANDOFF §0 rule 2), counts them for «مستواك» and passes the accepted
 * seconds on to «ميلادي».
 */
export function useLevelTracker() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const phone = useSession((s) => s.account?.phone);

  useEffect(() => {
    useLevelLive.setState({
      pending: { app: 0, ad: 0 },
      blocked: null,
      until: null,
      counting: false,
    });
    usePresence.setState({ pending: 0 });
    setOnlineIds([]);
    if (!phone) return;
    let last = Date.now();
    let stopped = false;
    const mark = () => {
      last = Date.now();
    };
    const events = ['pointerdown', 'keydown', 'scroll', 'touchstart'] as const;
    events.forEach((e) => {
      window.addEventListener(e, mark, { passive: true, capture: true });
    });

    const save = () => {
      void storage.set(PENDING_KEY, { phone, ...useLevelLive.getState().pending });
    };
    // The «ميلادي» bar shows the same unsent seconds.
    const setPending = (pending: Pending) => {
      useLevelLive.setState({ pending });
      usePresence.setState({ pending: pending.app });
    };

    const flush = async () => {
      const { pending } = useLevelLive.getState();
      if (inFlight || stopped || pending.app < MIN_BATCH_S) return;
      const { send } = batch(pending);
      inFlight = true;
      try {
        const r = await pingActivity(phone, getDeviceId(), send.app, send.ad);
        setOnlineIds(r.online);
        if (applyPresencePing(r.presence)) {
          const awarded = r.presence?.awarded ?? 0;
          toast(
            awarded
              ? t('birthday.dayCounted', { points: awarded })
              : t('birthday.dayCountedNoPoints'),
          );
          void queryClient.invalidateQueries({ queryKey: queryKeys.points(phone) });
        }
        if (!r.ok) {
          useLevelLive.setState({
            blocked: r.reason === 'disabled' ? null : r.reason,
            until: r.until ?? null,
          });
          // Levels switched off while «ميلادي» still counts: keep sending.
          if (r.reason === 'disabled' && r.presence?.ok) {
            const { pending } = useLevelLive.getState();
            setPending({
              app: Math.max(0, pending.app - send.app),
              ad: Math.max(0, pending.ad - send.ad),
            });
            save();
            return;
          }
          // Another device, or nothing left to count: stop until the app is opened again.
          setPending({ app: 0, ad: 0 });
          stopped = true;
          save();
          return;
        }
        const { pending } = useLevelLive.getState();
        setPending({
          app: Math.max(0, pending.app - send.app),
          ad: Math.max(0, pending.ad - send.ad),
        });
        useLevelLive.setState({ blocked: null, until: null });
        save();
        queryClient.setQueryData(levelKey(phone), (old: unknown) =>
          old && typeof old === 'object' ? { ...old, ...r, today: { app: r.app, ad: r.ad } } : old,
        );
        // «تحقيق الربح» shows the same 30 days: keep its clock in step without refetching.
        if (r.seconds !== undefined) {
          const seconds = r.seconds;
          queryClient.setQueryData(walletKey(phone), (old: unknown) =>
            old && typeof old === 'object' ? { ...old, seconds } : old,
          );
        }
        if (r.level_up && r.level) {
          toast(t('levels.up', { name: r.level.name, emoji: r.level.emoji }));
          void queryClient.invalidateQueries({ queryKey: levelKey(phone) });
        }
      } catch {
        // Offline or a hiccup: keep the seconds for the next try.
      } finally {
        inFlight = false;
      }
    };

    void storage.get<{ phone?: string } & Partial<Pending>>(PENDING_KEY).then((saved) => {
      if (saved?.phone !== phone) return;
      const { pending } = useLevelLive.getState();
      setPending({
        app: Math.min(MAX_PENDING_S, pending.app + (saved.app ?? 0)),
        ad: Math.min(MAX_PENDING_S, pending.ad + (saved.ad ?? 0)),
      });
    });

    const timer = window.setInterval(() => {
      const live = useLevelLive.getState();
      const before = live.pending;
      const next = stopped
        ? before
        : tick(before, {
            visible: document.visibilityState === 'visible',
            lastTouchMs: last,
            nowMs: Date.now(),
            ad: watchingAd(),
          });
      if (live.counting !== (next !== before)) useLevelLive.setState({ counting: next !== before });
      if (next === before) return;
      setPending(next);
      if (next.app % 30 === 0) save();
      if (next.app >= FLUSH_EVERY_S) void flush();
    }, 1000);

    const onHide = () => {
      if (document.visibilityState === 'hidden') void flush();
    };
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', onHide);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', onHide);
      events.forEach((e) => {
        window.removeEventListener(e, mark, { capture: true });
      });
      save();
    };
  }, [phone, queryClient, t]);
}

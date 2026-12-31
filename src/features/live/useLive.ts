import { useQuery } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState } from 'react';
import { getLiveNow, getLiveState, type LiveComment, type LiveState } from '@/api/live';
import { isMissingRpc } from '@/api/errors';
import { useSession } from '@/state/session';

/** Who is live, and whether I may broadcast; refreshed every minute while «خواطر» is open. */
export function useLiveNow() {
  const phone = useSession((s) => s.account?.phone ?? '');
  return useQuery({
    queryKey: ['live', 'now', phone],
    queryFn: () => getLiveNow(phone),
    enabled: Boolean(phone),
    staleTime: 15_000,
    refetchInterval: 60_000,
    refetchIntervalInBackground: false,
    retry: (n, e) => n < 2 && !isMissingRpc(e),
  });
}

const EVERY_MS = 5000;
const KEEP = 80;

/** New comments under the old ones, once each, without the hidden ones. */
export function mergeComments(
  old: LiveComment[],
  add: LiveComment[],
  hidden: number[],
): LiveComment[] {
  const seen = new Set(old.map((c) => c.id));
  const gone = new Set(hidden);
  const all = [...old, ...add.filter((c) => !seen.has(c.id))].filter((c) => !gone.has(c.id));
  return all.slice(-KEEP);
}

/**
 * Asks every 5 seconds: still on, how many watch, new comments. The same call tells the
 * database this phone is still here, so it goes on in the background too.
 */
export function useLiveState(id: string | null, onState?: (s: LiveState) => void) {
  const phone = useSession((s) => s.account?.phone ?? '');
  const [state, setState] = useState<LiveState | null>(null);
  const [comments, setComments] = useState<LiveComment[]>([]);
  const last = useRef(0);
  const tell = useRef(onState);
  useEffect(() => {
    tell.current = onState;
  });
  const ask = useCallback(async () => {
    if (!id) return true;
    try {
      const s = await getLiveState(phone, id, last.current);
      last.current = Math.max(last.current, ...s.comments.map((c) => c.id));
      setState(s);
      tell.current?.(s);
      setComments((old) => mergeComments(old, s.comments, s.hidden));
      return s.status === 'live' || s.status === 'preparing';
    } catch {
      // The next one may work; the server ends the broadcast by itself if none does.
      return true;
    }
  }, [id, phone]);
  useEffect(() => {
    if (!id) return;
    let on = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const loop = async () => {
      const more = await ask();
      if (on && more) timer = setTimeout(() => void loop(), EVERY_MS);
    };
    void loop();
    return () => {
      on = false;
      clearTimeout(timer);
    };
  }, [id, ask]);
  const drop = useCallback((test: (c: LiveComment) => boolean) => {
    setComments((old) => old.filter((c) => !test(c)));
  }, []);
  return { state, comments, refresh: ask, drop };
}

/** Keeps the screen on while a broadcast is open (where the browser can). */
export function useAwake(on: boolean) {
  useEffect(() => {
    if (!on) return;
    const wake = (navigator as { wakeLock?: WakeLock }).wakeLock;
    if (!wake) return;
    let lock: WakeLockSentinel | null = null;
    let left = false;
    const take = () => {
      if (document.visibilityState !== 'visible') return;
      wake.request('screen').then(
        (l) => {
          if (left) void l.release();
          else lock = l;
        },
        () => undefined,
      );
    };
    take();
    document.addEventListener('visibilitychange', take);
    return () => {
      left = true;
      document.removeEventListener('visibilitychange', take);
      void lock?.release();
    };
  }, [on]);
}

interface Box {
  top: number;
  /** Only while the keyboard is up; otherwise the layer's own full height. */
  height: number | undefined;
}

const typing = () =>
  document.activeElement?.matches('input:not([type=checkbox]), textarea, select') ?? false;

/**
 * The part of the screen that is really visible. The iPhone's keyboard slides fixed layers up
 * and sometimes leaves them there: following this keeps «×» and the comment box in sight. The
 * height is followed only while something is being typed: a phone may never say that the keyboard
 * went, and the broadcast would stay in half of the screen.
 */
export function useVisibleBox(): Box | undefined {
  const [box, setBox] = useState<Box>();
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    let later: ReturnType<typeof setTimeout> | undefined;
    const read = () => {
      const keys = typing();
      // Pinched in: the whole screen, wherever the fingers go.
      const pinched = vv.scale > 1.01;
      const top = pinched && !keys ? 0 : Math.max(0, Math.round(vv.offsetTop));
      const height = keys ? Math.round(vv.height) : undefined;
      setBox((b) => (b?.top === top && b.height === height ? b : { top, height }));
    };
    // The keyboard takes a moment to come and go.
    const soon = () => {
      clearTimeout(later);
      later = setTimeout(read, 350);
    };
    read();
    vv.addEventListener('resize', read);
    vv.addEventListener('scroll', read);
    document.addEventListener('focusin', soon);
    document.addEventListener('focusout', soon);
    return () => {
      clearTimeout(later);
      vv.removeEventListener('resize', read);
      vv.removeEventListener('scroll', read);
      document.removeEventListener('focusin', soon);
      document.removeEventListener('focusout', soon);
    };
  }, []);
  return box;
}

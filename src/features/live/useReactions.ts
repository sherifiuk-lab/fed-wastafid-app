import { useCallback, useEffect, useRef, useState } from 'react';
import { sendLiveReaction } from '@/api/live';
import { useSession } from '@/state/session';
import { newReactions, REACTIONS, type ReactionKind } from './reactions';

export interface Float {
  id: number;
  icon: string;
  /** Sideways, in pixels. */
  x: number;
}

const SEND_MS = 2000;
/** The most shown from one answer: a busy broadcast must not slow the phone down. */
const MAX_SHOWN = 14;

/** Reactions floating over the video: mine at once, the others' as their count goes up. */
export function useReactions(id: string | null, totals: Record<string, number> | undefined) {
  const phone = useSession((s) => s.account?.phone ?? '');
  const [floats, setFloats] = useState<Float[]>([]);
  const next = useRef(0);
  const waiting = useRef<Record<string, number>>({});
  const mine = useRef<Record<string, number>>({});
  const before = useRef<Record<string, number> | null>(null);

  const show = useCallback((kind: ReactionKind) => {
    const icon = REACTIONS.find((r) => r.kind === kind)?.icon ?? '';
    const item = { id: next.current++, icon, x: Math.round(Math.random() * 70) };
    setFloats((old) => [...old.slice(-40), item]);
    setTimeout(() => {
      setFloats((old) => old.filter((f) => f.id !== item.id));
    }, 2700);
  }, []);

  useEffect(() => {
    if (!totals) return;
    const old = before.current;
    before.current = totals;
    // The first answer is what came before I did.
    if (!old) return;
    const all = newReactions(old, totals, mine.current).flatMap(({ kind, n }) =>
      Array.from({ length: Math.min(n, MAX_SHOWN) }, () => kind),
    );
    mine.current = {};
    // Spread until the next answer comes.
    all.slice(0, MAX_SHOWN).forEach((kind, i, list) => {
      setTimeout(
        () => {
          show(kind);
        },
        (i * 4500) / list.length,
      );
    });
  }, [totals, show]);

  // One kind each time, so a burst of taps is one small call.
  useEffect(() => {
    if (!id) return;
    const timer = setInterval(() => {
      const kind = Object.keys(waiting.current)[0];
      if (!kind) return;
      const n = Math.min(waiting.current[kind] ?? 0, 20);
      waiting.current = Object.fromEntries(
        Object.entries(waiting.current).filter(([k]) => k !== kind),
      );
      mine.current[kind] = (mine.current[kind] ?? 0) + n;
      // A lost heart is not worth a message.
      sendLiveReaction(phone, id, kind, n).catch(() => undefined);
    }, SEND_MS);
    return () => {
      clearInterval(timer);
    };
  }, [id, phone]);

  const tap = useCallback(
    (kind: ReactionKind) => {
      show(kind);
      waiting.current[kind] = (waiting.current[kind] ?? 0) + 1;
    },
    [show],
  );
  return { floats, tap };
}

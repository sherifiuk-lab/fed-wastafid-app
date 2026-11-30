import { useCallback, useEffect, useRef, useState } from 'react';
import type { DrawItem } from '@/api/draws';
import { spinTarget, type Segment } from '@/lib/wheel';
import { burstConfetti, prefersReducedMotion, tap } from './celebrate';

/** One spin per winner (HANDOFF §3.5). */
export const SPIN_MS = 5600;
const BEFORE_FIRST_MS = 600;
const BETWEEN_WINNERS_MS = 2200;

/** Same marker as the current app: the automatic reveal plays once per device. */
export const seenKey = (roundId: string) => `fw_draw_seen_${roundId}`;
/** Opening the draw later than this after the result shows it directly. */
export const AUTO_REVEAL_WINDOW_MS = 30 * 60 * 1000;

export function wasSeen(roundId: string): boolean {
  try {
    return Boolean(localStorage.getItem(seenKey(roundId)));
  } catch {
    return false;
  }
}

export function markSeen(roundId: string): void {
  try {
    localStorage.setItem(seenKey(roundId), '1');
  } catch {
    // ignore
  }
}

const sleep = (ms: number) =>
  new Promise<void>((resolve) => {
    window.setTimeout(resolve, ms);
  });

export interface RevealState {
  playing: boolean;
  rotation: number;
  durationMs: number;
  winnerIndex: number | null;
  /** Winners shown so far during the reveal. */
  shown: DrawItem['winners'];
}

/** Spins the wheel to each server-chosen winner in turn. */
export function useReveal() {
  const [state, setState] = useState<RevealState>({
    playing: false,
    rotation: 0,
    durationMs: 0,
    winnerIndex: null,
    shown: [],
  });
  const rotation = useRef(0);
  const alive = useRef(true);
  const playing = useRef(false);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const play = useCallback(async (item: DrawItem, segments: readonly Segment[]) => {
    // Read through a function: the component may unmount during any await.
    const mounted = () => alive.current;
    if (playing.current || !item.winners.length) return;
    playing.current = true;
    markSeen(item.roundId);
    const reduce = prefersReducedMotion();
    setState((s) => ({ ...s, playing: true, shown: [], winnerIndex: null }));
    if (!reduce) await sleep(BEFORE_FIRST_MS);

    for (const winner of item.winners) {
      if (!mounted()) return;
      const matches = segments.flatMap((s, i) => (s.key === winner.key ? [i] : []));
      const index = matches[Math.floor(Math.random() * matches.length)] ?? 0;
      if (reduce) {
        rotation.current = spinTarget(rotation.current, index, segments.length, 0, 0);
        setState((s) => ({
          ...s,
          rotation: rotation.current,
          durationMs: 0,
          winnerIndex: index,
          shown: [...s.shown, winner],
        }));
        continue;
      }
      rotation.current = spinTarget(
        rotation.current,
        index,
        segments.length,
        6,
        Math.random() * 0.6 - 0.3,
      );
      setState((s) => ({
        ...s,
        rotation: rotation.current,
        durationMs: SPIN_MS,
        winnerIndex: null,
      }));
      await sleep(SPIN_MS + 80);
      if (!mounted()) return;
      tap();
      burstConfetti();
      setState((s) => ({ ...s, winnerIndex: index, shown: [...s.shown, winner] }));
      await sleep(BETWEEN_WINNERS_MS);
    }
    playing.current = false;
    if (mounted()) setState((s) => ({ ...s, playing: false, durationMs: 0 }));
  }, []);

  return { state, play };
}

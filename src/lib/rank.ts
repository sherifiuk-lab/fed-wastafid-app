export type RankKey = 'new' | 'active' | 'ambassador' | 'leader';

export interface RankInfo {
  key: RankKey;
  /** Next rank, or null at the top. */
  next: RankKey | null;
  /** Points still needed for the next rank (0 at the top). */
  remaining: number;
  /** Progress inside the current band, 0–100. */
  progress: number;
}

const BANDS: readonly { key: RankKey; min: number }[] = [
  { key: 'new', min: 0 },
  { key: 'active', min: 3 },
  { key: 'ambassador', min: 10 },
  { key: 'leader', min: 25 },
];

/** Ranks from HANDOFF §3.4: 0–2 new, 3–9 active, 10–24 ambassador, 25+ leader. */
export function getRank(points: number): RankInfo {
  const p = Math.max(0, Math.floor(points));
  let index = 0;
  BANDS.forEach((band, i) => {
    if (p >= band.min) index = i;
  });
  const current = BANDS[index] ?? { key: 'new' as const, min: 0 };
  const nextBand = BANDS[index + 1];
  if (!nextBand) return { key: current.key, next: null, remaining: 0, progress: 100 };
  const span = nextBand.min - current.min;
  return {
    key: current.key,
    next: nextBand.key,
    remaining: nextBand.min - p,
    progress: Math.round(((p - current.min) / span) * 100),
  };
}

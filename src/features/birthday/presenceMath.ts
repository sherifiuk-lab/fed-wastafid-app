// The time itself is counted by the one time counter (levels/tracker, trackerMath).

export function wholeMinutes(seconds: number): number {
  return Math.floor(Math.max(0, seconds) / 60);
}

/** 0..100 for the progress bar. */
export function percent(seconds: number, required: number): number {
  if (required <= 0) return 0;
  return Math.min(100, Math.round((Math.max(0, seconds) / required) * 100));
}

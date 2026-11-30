/** Nearest reward above the balance, and progress from the previous step. */
export function nextRewardProgress(
  points: number,
  rewards: readonly { title: string; points: number }[],
) {
  const sorted = rewards.filter((r) => r.points > 0).sort((a, b) => a.points - b.points);
  if (!sorted.length) return { state: 'none' as const, percent: 0 };
  const next = sorted.find((r) => r.points > points);
  if (!next) return { state: 'all' as const, percent: 100 };
  const from = [...sorted].reverse().find((r) => r.points <= points)?.points ?? 0;
  const percent = Math.max(4, Math.min(100, ((points - from) / (next.points - from)) * 100));
  return { state: 'next' as const, title: next.title, remaining: next.points - points, percent };
}

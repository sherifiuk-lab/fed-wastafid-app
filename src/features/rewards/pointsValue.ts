import type { Wallet } from '@/api/wallet';

export interface PointsValueNote {
  /** What the deducted points are worth in «تحقيق الربح», in piasters. */
  piasters: number;
  /** Points the member keeps after joining. */
  left: number;
}

/**
 * The «these points are worth X ج» note on the draw join sheet (item 8, option A).
 * Shown only when money is on, the member already qualifies to convert, and the draw
 * really deducts points. Information only: the server still decides everything.
 */
export function pointsValueNote(
  wallet: Pick<Wallet, 'rules' | 'eligible'> | undefined,
  cost: number,
  balance: number,
  deducts: boolean,
): PointsValueNote | null {
  if (!wallet || !deducts || cost <= 0) return null;
  const { rules } = wallet;
  if (!rules.enabled || !wallet.eligible || rules.block_points <= 0) return null;
  const piasters = Math.round((cost * rules.block_piasters) / rules.block_points);
  if (piasters <= 0) return null;
  return { piasters, left: Math.max(0, balance - cost) };
}

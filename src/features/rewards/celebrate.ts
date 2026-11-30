import { Haptics, ImpactStyle } from '@capacitor/haptics';
import confetti from 'canvas-confetti';

export const prefersReducedMotion = () =>
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Light tap (wheel stops, joining a draw). No-op where unsupported. */
export function tap(): void {
  Haptics.impact({ style: ImpactStyle.Light }).catch(() => undefined);
}

/** Confetti for a winner; skipped for reduced motion (HANDOFF §9). */
export function burstConfetti(): void {
  if (prefersReducedMotion()) return;
  void confetti({
    particleCount: 120,
    spread: 75,
    startVelocity: 42,
    origin: { y: 0.35 },
    colors: ['#008069', '#F2B100', '#E4572E', '#6C4AB6', '#00A884', '#FF8A3D'],
    disableForReducedMotion: true,
  });
}

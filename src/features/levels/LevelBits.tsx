import { cn } from '@/components/ui/cn';
import { clock, pct } from './trackerMath';

/**
 * «1:05:09» that moves every second while the time is being counted, with a small pulsing dot.
 * The seconds come from this device's own counter, so ticking costs no request.
 */
export function Clock({
  seconds,
  ticking = false,
  className,
}: {
  seconds: number;
  ticking?: boolean;
  className?: string;
}) {
  return (
    <bdi dir="ltr" className={cn('inline-flex items-center gap-1 tabular-nums', className)}>
      {ticking ? (
        <span aria-hidden className="relative inline-flex size-1.5">
          <span className="absolute inset-0 animate-ping rounded-full bg-wa-bright opacity-70" />
          <span className="relative size-1.5 rounded-full bg-wa-bright" />
        </span>
      ) : null}
      {clock(seconds)}
    </bdi>
  );
}

/** A labelled progress bar: value / goal. */
export function Meter({
  label,
  value,
  goal,
  text,
  tone = 'brand',
}: {
  label: string;
  value: number;
  goal: number;
  text: React.ReactNode;
  tone?: 'brand' | 'gold' | 'read';
}) {
  const p = pct(value, goal);
  return (
    <div>
      <div className="flex items-baseline justify-between gap-2 text-sm">
        <span className="font-bold">{label}</span>
        <span className="shrink-0 whitespace-nowrap text-xs text-sub tabular-nums">{text}</span>
      </div>
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={p}
        className="mt-1.5 h-2.5 overflow-hidden rounded-pill bg-chip"
      >
        <div
          className={cn(
            'h-full rounded-pill transition-[width] duration-500',
            tone === 'brand' && 'bg-brand',
            tone === 'gold' && 'bg-gold',
            tone === 'read' && 'bg-read',
          )}
          style={{ width: `${String(p)}%` }}
        />
      </div>
    </div>
  );
}

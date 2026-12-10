import { useTranslation } from 'react-i18next';
import { cn } from '@/components/ui/cn';
import { formatCount } from '@/lib/format';
import { hm, pct } from './trackerMath';

/** «3 س 20 د». */
export function Duration({ seconds }: { seconds: number }) {
  const { t } = useTranslation();
  const { h, m } = hm(seconds);
  return (
    <>
      {h > 0
        ? t('levels.hm', { h: formatCount(h), m: formatCount(m) })
        : t('levels.m', { m: formatCount(m) })}
    </>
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
        <span className="text-xs text-sub tabular-nums">{text}</span>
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

import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { EyeIcon } from '@/components/icons';
import { cn } from '@/components/ui/cn';
import { formatCompact } from '@/lib/format';

/** The round buttons over the video. */
export const ROUND =
  'grid size-12 shrink-0 place-items-center rounded-full bg-stage/70 text-white hover:bg-stage';

/** «مباشر» in red with how many are watching. */
export function LiveBadge({ viewers }: { viewers: number }) {
  const { t } = useTranslation();
  return (
    <span className="flex shrink-0 items-center gap-1.5 text-xs font-bold text-white">
      <span className="rounded-md bg-[#d6002b] px-2 py-0.5">{t('live.badge')}</span>
      <span className="flex items-center gap-1 tabular-nums">
        <EyeIcon size={15} />
        <span aria-hidden>{formatCompact(viewers)}</span>
        <span className="sr-only">{t('live.viewers', { n: viewers })}</span>
      </span>
    </span>
  );
}

/** A circle filled as far as `part` (0 to 1), in the text's colour, around what it holds. */
export function Ring({
  size,
  part,
  className,
  children,
}: {
  size: number;
  part: number;
  className?: string;
  children: ReactNode;
}) {
  const r = size / 2 - 2.5;
  const all = 2 * Math.PI * r;
  return (
    <span
      className={cn('relative grid shrink-0 place-items-center', className)}
      style={{ width: size, height: size }}
    >
      <svg aria-hidden width={size} height={size} className="absolute inset-0 -rotate-90">
        <g fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round">
          <circle cx={size / 2} cy={size / 2} r={r} opacity="0.25" />
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            strokeDasharray={`${String(all * Math.max(0.01, Math.min(1, part)))} ${String(all)}`}
          />
        </g>
      </svg>
      {children}
    </span>
  );
}

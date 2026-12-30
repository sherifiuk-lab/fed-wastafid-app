import type { ReactNode } from 'react';
import { cn } from '@/components/ui/cn';
import { labelTransform, slicePath, type Segment } from '@/lib/wheel';

const R = 148;
/** Names around a middle that takes a third of the wheel. */
export const HUB_LABELS = 0.67;

export interface WheelProps {
  segments: readonly Segment[];
  rotation: number;
  durationMs: number;
  winnerIndex: number | null;
  label: string;
  /** Another width than on the prizes page. */
  className?: string;
  /** What covers the middle instead of the gift: names then move outwards, clear of it. */
  hub?: ReactNode;
  pointer?: boolean;
}

/** SVG wheel (HANDOFF §3.5): pointer on top, 🎁 hub, slices clockwise from 12 o'clock. */
export function Wheel({
  segments,
  rotation,
  durationMs,
  winnerIndex,
  label,
  className = 'max-w-[320px]',
  hub,
  pointer = true,
}: WheelProps) {
  const n = segments.length;
  const fontSize = n > 28 ? 7.5 : n > 16 ? 10 : 12.5;
  // With many entrants the names are too small to read: the full list sits under the wheel.
  const showNames = n <= 40;
  return (
    <div
      className={cn('relative mx-auto aspect-square w-full', className)}
      role="img"
      aria-label={label}
    >
      {/* Pointer */}
      {pointer ? (
        <svg
          aria-hidden
          viewBox="0 0 28 24"
          className="absolute start-1/2 top-[-6px] z-10 w-7 -translate-x-1/2 rtl:translate-x-1/2 drop-shadow"
        >
          <path
            d="M2 2h24L14 22Z"
            fill="#0F0F0F"
            stroke="#FFFFFF"
            strokeWidth="2"
            strokeLinejoin="round"
          />
        </svg>
      ) : null}
      <div
        data-wheel
        className="size-full rounded-full will-change-transform"
        style={{
          transform: `rotate(${String(rotation)}deg)`,
          transition: durationMs
            ? `transform ${String(durationMs)}ms cubic-bezier(0.12, 0.62, 0.08, 1)`
            : 'none',
        }}
      >
        <svg viewBox="-150 -150 300 300" className="size-full" aria-hidden>
          <circle r="149" fill="#FFFFFF" />
          {segments.map((s, i) => {
            const { transform } = labelTransform(
              i,
              n,
              R,
              hub === undefined ? undefined : HUB_LABELS,
            );
            return (
              <g key={`${s.key}-${String(i)}`}>
                <path
                  d={slicePath(i, n, R)}
                  fill={s.color}
                  stroke={i === winnerIndex ? '#FFFFFF' : 'none'}
                  strokeWidth={i === winnerIndex ? 5 : 0}
                  opacity={winnerIndex === null || i === winnerIndex ? 1 : 0.55}
                />
                {showNames ? (
                  <text
                    transform={transform}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fill={s.textColor}
                    fontSize={fontSize}
                    fontWeight={700}
                    fontFamily="inherit"
                  >
                    {s.label}
                  </text>
                ) : null}
              </g>
            );
          })}
          <circle r="149" fill="none" stroke="#FFFFFF" strokeWidth="3" />
        </svg>
      </div>
      {hub === undefined ? (
        <div
          aria-hidden
          className="absolute start-1/2 top-1/2 grid size-14 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border-4 border-white bg-ink text-2xl rtl:translate-x-1/2"
        >
          🎁
        </div>
      ) : (
        hub
      )}
    </div>
  );
}

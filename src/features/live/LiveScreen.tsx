import type { ReactNode } from 'react';
import { MemberFace } from '@/features/follows/MemberFace';
import { WHEEL_COLORS } from '@/lib/wheel';
import { LiveBadge, Ring } from './LiveBadge';

interface Card {
  id: string;
  name: string;
  avatar: string;
}

/** Dark at the top and the bottom, so the words read over any picture. */
export function Scrim({ tall = false }: { tall?: boolean }) {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0">
      <div className="absolute inset-x-0 top-0 h-52 bg-linear-to-b from-stage/90 to-transparent" />
      <div
        className={`absolute inset-x-0 bottom-0 bg-linear-to-t from-stage via-stage/80 to-transparent ${tall ? 'h-[64%]' : 'h-[46%]'}`}
      />
    </div>
  );
}

/** Whose broadcast, how long is left (the ring), how many watch, then the buttons. */
export function TopBar({
  host,
  part,
  title,
  viewers,
  children,
}: {
  host: Card;
  part: number;
  title: ReactNode;
  viewers: number | undefined;
  children: ReactNode;
}) {
  return (
    <header className="relative flex items-center gap-2 px-3 pt-[calc(env(safe-area-inset-top)+12px)]">
      <Ring size={54} part={part} className="text-[#f2b100]">
        <MemberFace card={host} size={42} />
      </Ring>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        {title}
        {viewers === undefined ? null : <LiveBadge viewers={viewers} />}
      </div>
      {children}
    </header>
  );
}

/** The host inside the colours of the wheel, once it is over. */
export function WheelFace({ card, size }: { card: Card; size: number }) {
  const step = 360 / WHEEL_COLORS.length;
  const stops = WHEEL_COLORS.map(
    (c, i) => `${c} ${String(i * step)}deg ${String((i + 1) * step)}deg`,
  ).join(',');
  return (
    <span
      className="grid shrink-0 place-items-center rounded-full border-[3px] border-white"
      style={{ width: size, height: size, background: `conic-gradient(${stops})` }}
    >
      <MemberFace card={card} size={Math.round(size * 0.74)} />
    </span>
  );
}

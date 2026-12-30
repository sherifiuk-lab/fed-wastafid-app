import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/components/ui/cn';
import { ROUND } from './LiveBadge';
import { Heart, LiveIcon } from './LiveIcons';
import { REACTIONS, type ReactionKind } from './reactions';
import type { Float } from './useReactions';

export function Floating({ items }: { items: Float[] }) {
  return (
    <div aria-hidden className="pointer-events-none absolute end-5 bottom-44 z-20 h-0 w-20">
      {items.map((f) => (
        <span key={f.id} className="fw-float absolute bottom-0 text-3xl" style={{ left: f.x }}>
          {f.icon}
        </span>
      ))}
    </div>
  );
}

/** The heart beside the comment box. */
export function HeartButton({ onTap }: { onTap: (kind: ReactionKind) => void }) {
  const { t } = useTranslation();
  return (
    <button
      type="button"
      aria-label={t('live.reacts.heart')}
      onClick={() => {
        onTap('heart');
      }}
      className="grid size-14 shrink-0 place-items-center rounded-full bg-white text-[#e11d48] active:scale-110"
    >
      <Heart size={32} />
    </button>
  );
}

/** The reactions in one bar: all of them, or those beside the heart. */
export function ReactionBar({
  onTap,
  heart = true,
  children,
}: {
  onTap: (kind: ReactionKind) => void;
  heart?: boolean;
  children?: ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <div
      role="group"
      aria-label={t('live.react')}
      className="flex touch-pan-y items-center justify-around rounded-pill bg-stage/85 p-2"
    >
      {REACTIONS.filter((r) => heart || r.kind !== 'heart').map((r) => (
        <button
          key={r.kind}
          type="button"
          aria-label={t(`live.reacts.${r.kind}`)}
          onClick={() => {
            onTap(r.kind);
          }}
          className={cn(
            'grid size-12 place-items-center rounded-full text-[28px] active:scale-110',
            r.kind === 'heart' && 'bg-white text-[#e11d48]',
          )}
        >
          {r.kind === 'heart' ? <Heart size={28} /> : <span aria-hidden>{r.icon}</span>}
        </button>
      ))}
      {children}
    </div>
  );
}

/** Puts the comments aside; `edge`: the tab they leave at the side, counting what came since. */
export function ChatToggle({
  hidden,
  unread,
  edge = false,
  onClick,
}: {
  hidden: boolean;
  unread: number;
  edge?: boolean;
  onClick: () => void;
}) {
  const { t } = useTranslation();
  return (
    <button
      type="button"
      aria-label={t(hidden ? 'live.showChat' : 'live.hideChat')}
      onClick={onClick}
      className={
        edge
          ? 'pointer-events-auto flex h-18 w-14 flex-col items-center justify-center gap-0.5 rounded-e-3xl bg-white text-[#006b58]'
          : cn(ROUND, 'relative')
      }
    >
      <LiveIcon name="chat" />
      {unread > 0 ? (
        <span
          aria-hidden
          className={cn(
            'text-xs font-bold tabular-nums',
            !edge && 'absolute -top-1 end-0 min-w-5 rounded-pill bg-[#f2b100] px-1 text-[#2a2000]',
          )}
        >
          {unread > 99 ? '99+' : unread}
        </span>
      ) : null}
    </button>
  );
}

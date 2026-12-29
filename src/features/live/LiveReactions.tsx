import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { REACTIONS, type ReactionKind } from './reactions';
import type { Float } from './useReactions';

export function Floating({ items }: { items: Float[] }) {
  return (
    <div aria-hidden className="pointer-events-none absolute end-5 bottom-52 h-0 w-20">
      {items.map((f) => (
        <span key={f.id} className="fw-float absolute bottom-0 text-3xl" style={{ left: f.x }}>
          {f.icon}
        </span>
      ))}
    </div>
  );
}

/** The reactions, then (children) the microphone and the comments' button. */
export function ReactionBar({
  onTap,
  children,
}: {
  onTap: (kind: ReactionKind) => void;
  children?: ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <div
      role="group"
      aria-label={t('live.react')}
      className="flex touch-pan-y justify-between gap-1"
    >
      {REACTIONS.map((r) => (
        <button
          key={r.kind}
          type="button"
          aria-label={t(`live.reacts.${r.kind}`)}
          onClick={() => {
            onTap(r.kind);
          }}
          className="grid h-11 min-w-0 flex-1 place-items-center rounded-pill bg-black/50 text-2xl active:scale-110"
        >
          <span aria-hidden>{r.icon}</span>
        </button>
      ))}
      {children}
    </div>
  );
}

/** Hides the comments, or brings them back; counts what came meanwhile. */
export function ChatToggle({
  hidden,
  unread,
  onClick,
}: {
  hidden: boolean;
  unread: number;
  onClick: () => void;
}) {
  const { t } = useTranslation();
  return (
    <button
      type="button"
      aria-label={t(hidden ? 'live.showChat' : 'live.hideChat')}
      onClick={onClick}
      className="relative grid h-11 min-w-0 flex-1 place-items-center rounded-pill bg-black/50 text-xl"
    >
      <span aria-hidden>{hidden ? '💬' : '⇥'}</span>
      {unread > 0 ? (
        <span
          aria-hidden
          className="absolute -top-1 end-0 min-w-5 rounded-pill bg-[#d6002b] px-1 text-center text-xs font-extrabold tabular-nums"
        >
          {unread > 99 ? '99+' : unread}
        </span>
      ) : null}
    </button>
  );
}

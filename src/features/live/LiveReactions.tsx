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

export function ReactionBar({ onTap }: { onTap: (kind: ReactionKind) => void }) {
  const { t } = useTranslation();
  return (
    <div role="group" aria-label={t('live.react')} className="flex justify-between gap-1">
      {REACTIONS.map((r) => (
        <button
          key={r.kind}
          type="button"
          aria-label={t(`live.reacts.${r.kind}`)}
          onClick={() => {
            onTap(r.kind);
          }}
          className="grid h-11 flex-1 place-items-center rounded-pill bg-black/50 text-2xl active:scale-110"
        >
          <span aria-hidden>{r.icon}</span>
        </button>
      ))}
    </div>
  );
}

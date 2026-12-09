import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import type { ReactionKind } from '@/api/posts';
import { cn } from '@/components/ui/cn';
import { REACTIONS } from './reactions';

/** The row of six reactions that pops up over a button after a long press. */
export function ReactionPicker({
  open,
  current,
  onPick,
  onClose,
  className,
}: {
  open: boolean;
  current: string | null;
  onPick: (k: ReactionKind) => void;
  onClose: () => void;
  className?: string;
}) {
  const { t } = useTranslation();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) onClose();
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    // Next tick, so the press that opened it doesn't close it.
    const id = window.setTimeout(() => {
      document.addEventListener('pointerdown', away);
    }, 0);
    document.addEventListener('keydown', esc);
    ref.current?.querySelector<HTMLButtonElement>('button')?.focus();
    return () => {
      window.clearTimeout(id);
      document.removeEventListener('pointerdown', away);
      document.removeEventListener('keydown', esc);
    };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div
      ref={ref}
      role="toolbar"
      aria-label={t('khawater.reactions.pick')}
      className={cn(
        'fw-pop absolute bottom-full z-30 mb-2 flex gap-1 rounded-pill bg-surface px-2 py-1.5 shadow-[0_6px_24px_rgb(0_0_0/0.2)]',
        className,
      )}
    >
      {REACTIONS.map((r) => (
        <button
          key={r.key}
          type="button"
          aria-label={t(`khawater.reactions.${r.key}`)}
          aria-pressed={current === r.key}
          onClick={() => {
            onPick(r.key);
          }}
          className={cn(
            'grid size-11 place-items-center rounded-full text-[30px] transition-transform hover:-translate-y-1 hover:scale-125 focus-visible:scale-125',
            current === r.key && 'bg-chip',
          )}
        >
          {r.emoji}
        </button>
      ))}
    </div>
  );
}

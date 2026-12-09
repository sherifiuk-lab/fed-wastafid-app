import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { ReactionKind } from '@/api/posts';
import { cn } from '@/components/ui/cn';
import { ReactionPicker } from './ReactionPicker';
import { reactionOf } from './reactions';
import { useLongPress } from './useLongPress';

/** «أعجبني»: tap = 👍 (or take it back), hold = pick one of six. */
export function ReactButton({
  current,
  onReact,
  variant = 'post',
  name,
}: {
  current: string | null;
  onReact: (k: ReactionKind | null) => void;
  variant?: 'post' | 'comment';
  /** For the comment version's label. */
  name?: string;
}) {
  const { t } = useTranslation();
  const [picker, setPicker] = useState(false);
  const r = reactionOf(current);
  const press = useLongPress(
    () => {
      onReact(current ? null : 'like');
    },
    () => {
      setPicker(true);
    },
  );
  const label = r
    ? t(
        `khawater.reactions.${variant === 'comment' ? `${r.key}Comment` : r.key}` as 'khawater.reactions.like',
      )
    : t('khawater.reactions.like');
  return (
    <span className="relative inline-flex">
      <button
        type="button"
        aria-pressed={Boolean(r)}
        aria-haspopup="true"
        {...(name ? { 'aria-label': `${label} ${name}` } : {})}
        {...press}
        style={r ? { color: r.color } : undefined}
        className={cn(
          'select-none [-webkit-touch-callout:none]',
          variant === 'post'
            ? 'flex h-10 w-full items-center justify-center gap-1.5 rounded-chip text-[14.5px] font-bold hover:bg-chip'
            : 'relative font-bold after:absolute after:-inset-2',
          !r && (variant === 'post' ? 'text-sub' : ''),
          r && 'fw-press',
        )}
      >
        {variant === 'post' ? <span aria-hidden>{r ? r.emoji : '👍'}</span> : null}
        {label}
      </button>
      <ReactionPicker
        open={picker}
        current={current}
        className={variant === 'post' ? 'start-0' : '-start-4'}
        onClose={() => {
          setPicker(false);
        }}
        onPick={(k) => {
          setPicker(false);
          onReact(k);
        }}
      />
    </span>
  );
}

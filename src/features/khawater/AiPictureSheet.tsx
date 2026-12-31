import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AI_PROMPT_MAX, getAiQuota, makeAiPicture } from '@/api/aiImage';
import { Sheet } from '@/components/ui/Sheet';
import { cn } from '@/components/ui/cn';
import { toast, toastError } from '@/components/ui/toast';
import { useErrorText } from '@/features/account/useErrorText';
import { useSession } from '@/state/session';

/** Looks the member can pick for a new picture (added to their words). */
const AI_STYLES = ['photo', 'watercolor', 'cartoon', 'islamic', 'oil'] as const;
type AiStyle = (typeof AI_STYLES)[number];

const aiQuotaKey = (phone: string) => ['ai-quota', phone] as const;

/**
 * «✨ صورة بالذكاء الاصطناعي»: the member describes a picture (or what to change in the
 * post's photo); it comes back in the feed's shape and goes into the post like a picked photo.
 * 3 a day, new or changed alike.
 */
export function AiPictureSheet({
  open,
  base,
  startWords,
  onClose,
  onPicture,
}: {
  open: boolean;
  /** The post's photo, to change it; null for a new picture. */
  base: Blob | null;
  startWords: string;
  onClose: () => void;
  onPicture: (file: File) => void;
}) {
  const { t } = useTranslation();
  return (
    <Sheet
      open={open}
      onOpenChange={(o) => {
        if (!o) onClose();
      }}
      title={base ? t('khawater.ai.editTitle') : t('khawater.ai.title')}
    >
      {open ? <AiForm base={base} startWords={startWords} onPicture={onPicture} /> : null}
    </Sheet>
  );
}

function AiForm({
  base,
  startWords,
  onPicture,
}: {
  base: Blob | null;
  startWords: string;
  onPicture: (file: File) => void;
}) {
  const { t } = useTranslation();
  const errorText = useErrorText();
  const queryClient = useQueryClient();
  const phone = useSession((s) => s.account?.phone ?? '');
  const quota = useQuery({
    queryKey: aiQuotaKey(phone),
    queryFn: () => getAiQuota(phone),
    enabled: Boolean(phone),
    staleTime: 0,
  });
  const [words, setWords] = useState(base ? '' : startWords.slice(0, AI_PROMPT_MAX));
  const [style, setStyle] = useState<AiStyle>('photo');
  const [busy, setBusy] = useState(false);
  const left = quota.data?.left;
  const none = left === 0;

  const make = async () => {
    if (!words.trim() || busy) return;
    setBusy(true);
    try {
      const request = base
        ? words.trim()
        : `${words.trim()}\n${t('khawater.ai.styleLine', { style: t(`khawater.ai.styles.${style}`) })}`;
      const picture = await makeAiPicture(phone, request, base);
      queryClient.setQueryData(aiQuotaKey(phone), { left: picture.left, limit: 3 });
      toast(t('khawater.ai.ready', { n: picture.left }));
      onPicture(picture.file);
    } catch (e) {
      toastError(errorText(e));
      void queryClient.invalidateQueries({ queryKey: aiQuotaKey(phone) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-3 pb-2">
      <label className="flex flex-col gap-1.5">
        <span className="text-sm font-extrabold">
          {base ? t('khawater.ai.editLabel') : t('khawater.ai.label')}
        </span>
        <textarea
          value={words}
          maxLength={AI_PROMPT_MAX}
          rows={3}
          disabled={busy}
          onChange={(e) => {
            setWords(e.target.value);
          }}
          placeholder={base ? t('khawater.ai.editPlaceholder') : t('khawater.ai.placeholder')}
          className="w-full resize-none rounded-chip border border-line bg-surface px-3 py-2.5 text-[15px] leading-relaxed outline-none focus:border-air"
        />
      </label>

      {base ? null : (
        <div role="radiogroup" aria-label={t('khawater.ai.style')} className="flex flex-wrap gap-2">
          {AI_STYLES.map((s) => (
            <button
              key={s}
              type="button"
              role="radio"
              aria-checked={style === s}
              disabled={busy}
              onClick={() => {
                setStyle(s);
              }}
              className={cn(
                'h-9 rounded-pill border px-3 text-[13px] font-bold',
                style === s
                  ? 'border-ink bg-primary text-on-primary'
                  : 'border-line bg-surface text-ink',
              )}
            >
              {t(`khawater.ai.styles.${s}`)}
            </button>
          ))}
        </div>
      )}

      <p className={cn('text-xs', none ? 'font-bold text-danger' : 'text-sub')}>
        {left === undefined
          ? t('khawater.ai.limit')
          : none
            ? t('khawater.ai.none')
            : t('khawater.ai.left', { n: left })}
      </p>

      {busy ? (
        <p
          role="status"
          className="fw-pop flex items-center justify-center gap-2 rounded-chip bg-gold-soft px-3 py-4 text-sm font-extrabold text-gold-ink"
        >
          <span aria-hidden className="fw-spin-slow inline-block text-lg">
            ✨
          </span>
          {base ? t('khawater.ai.changing') : t('khawater.ai.drawing')}
        </p>
      ) : null}

      <button
        type="button"
        disabled={busy || none || !words.trim()}
        onClick={() => void make()}
        className="h-12 rounded-pill bg-brand text-base font-extrabold text-white disabled:opacity-50"
      >
        {base ? t('khawater.ai.change') : t('khawater.ai.make')}
      </button>
    </div>
  );
}

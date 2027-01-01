import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/components/ui/cn';
import {
  MAX_SCALE,
  MIN_SCALE,
  TEXT_COLOURS,
  TEXT_MAX,
  TEXT_STYLES,
  type VideoText,
} from './videoText';

const chip = 'h-9 shrink-0 rounded-pill px-3.5 text-sm font-bold';

/** «Aa»: the words, their look and their colour. Where they go is up to the finger. */
export function TextPanel({
  value,
  onChange,
  onRemove,
  onDone,
}: {
  value: VideoText;
  onChange: (v: VideoText) => void;
  onRemove: () => void;
  onDone: () => void;
}) {
  const { t } = useTranslation();
  const area = useRef<HTMLTextAreaElement>(null);
  const resize = (by: number) => {
    onChange({
      ...value,
      scale: Math.min(MAX_SCALE, Math.max(MIN_SCALE, value.scale * by)),
    });
  };
  useEffect(() => {
    area.current?.focus();
  }, [value.id]);
  return (
    <section
      aria-label={t('khawater.editor.text')}
      className="flex flex-col gap-3 bg-[#06201b] px-4 pt-3 pb-[max(16px,env(safe-area-inset-bottom))]"
    >
      <div className="flex items-start gap-2">
        <textarea
          ref={area}
          rows={2}
          dir="auto"
          value={value.text}
          maxLength={TEXT_MAX}
          aria-label={t('khawater.editor.textLabel')}
          placeholder={t('khawater.editor.textLabel')}
          onChange={(e) => {
            onChange({ ...value, text: e.target.value });
          }}
          className="min-w-0 flex-1 resize-none rounded-2xl bg-[#124a40] px-4 py-2.5 text-base text-white placeholder:text-white/75"
        />
        <button
          type="button"
          aria-label={t('khawater.editor.textRemove')}
          onClick={onRemove}
          className="grid size-11 shrink-0 place-items-center rounded-full bg-[#124a40]"
        >
          <span aria-hidden>🗑</span>
        </button>
      </div>
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4">
        {TEXT_STYLES.map((s) => (
          <button
            key={s}
            type="button"
            aria-pressed={value.style === s}
            onClick={() => {
              onChange({ ...value, style: s });
            }}
            className={cn(chip, value.style === s ? 'bg-white text-[#06201b]' : 'bg-[#124a40]')}
          >
            {t(`khawater.editor.styles.${s}`)}
          </button>
        ))}
        <button
          type="button"
          onClick={() => {
            resize(1.2);
          }}
          className={cn(chip, 'bg-[#124a40]')}
        >
          {t('khawater.editor.bigger')}
        </button>
        <button
          type="button"
          onClick={() => {
            resize(1 / 1.2);
          }}
          className={cn(chip, 'bg-[#124a40]')}
        >
          {t('khawater.editor.smaller')}
        </button>
      </div>
      <div className="flex gap-3" role="group" aria-label={t('khawater.editor.colour')}>
        {TEXT_COLOURS.map((c) => (
          <button
            key={c}
            type="button"
            aria-label={t(`khawater.editor.colours.${c.slice(1) as 'ffffff'}`)}
            aria-pressed={value.colour === c}
            onClick={() => {
              onChange({ ...value, colour: c });
            }}
            style={{ background: c }}
            className={cn(
              "relative size-8 rounded-full border-2 after:absolute after:-inset-1.5 after:content-['']",
              value.colour === c ? 'border-white ring-2 ring-wa' : 'border-white/50',
            )}
          />
        ))}
      </div>
      <p className="flex justify-between gap-3 text-xs font-bold text-white/85">
        <span>{t('khawater.editor.dragHint')}</span>
        <span>{t('khawater.editor.pinchHint')}</span>
      </p>
      <button
        type="button"
        onClick={onDone}
        className="h-12 rounded-pill bg-[#00826a] text-base font-extrabold"
      >
        {t('khawater.editor.done')}
      </button>
    </section>
  );
}

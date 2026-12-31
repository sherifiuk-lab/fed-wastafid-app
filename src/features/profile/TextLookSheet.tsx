import { useTranslation } from 'react-i18next';
import { Sheet } from '@/components/ui/Sheet';
import { cn } from '@/components/ui/cn';
import { FONTS, SIZES, useTextLook } from '@/lib/textLook';

const SIZE_PX = { s: 15, m: 18, l: 21, xl: 25 } as const;

/** «الخط وحجم الكلام»: every typeface is written in itself, and the app changes with the tap. */
export function TextLookSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const { font, size, setFont, setSize } = useTextLook();
  return (
    <Sheet
      open={open}
      onOpenChange={(o) => {
        if (!o) onClose();
      }}
      title={t('textLook.title')}
    >
      <fieldset>
        <legend className="pb-2 text-sm font-bold">{t('textLook.size')}</legend>
        <div className="grid grid-cols-4 gap-2">
          {SIZES.map((s) => (
            <button
              key={s}
              type="button"
              aria-pressed={size === s}
              onClick={() => {
                setSize(s);
              }}
              className="flex h-18 flex-col items-center justify-center gap-0.5 rounded-xl border-2 border-transparent bg-chip text-xs font-bold aria-pressed:border-air"
            >
              <span aria-hidden className="leading-8" style={{ fontSize: SIZE_PX[s] }}>
                أ
              </span>
              {t(`textLook.sizes.${s}`)}
            </button>
          ))}
        </div>
      </fieldset>
      <p className="my-4 rounded-xl bg-chip p-3 text-base leading-relaxed">
        {t('textLook.sample')}
      </p>
      <fieldset>
        <legend className="pb-1 text-sm font-bold">{t('textLook.font')}</legend>
        <ul className="divide-y divide-line">
          {FONTS.map((f) => (
            <li key={f}>
              <button
                type="button"
                aria-pressed={font === f}
                onClick={() => {
                  setFont(f);
                }}
                className="flex min-h-14 w-full items-center gap-3 py-1.5 text-start"
              >
                <span
                  data-font={f}
                  className={cn(
                    'min-w-0 flex-1 text-lg',
                    f === 'app' ? 'fw-font-app' : 'font-sans',
                  )}
                >
                  {t(`textLook.fonts.${f}`)}
                </span>
                <span
                  aria-hidden
                  className={cn(
                    'grid size-6 shrink-0 place-items-center rounded-full border-2 text-sm',
                    font === f ? 'border-air bg-air text-on-air' : 'border-line',
                  )}
                >
                  {font === f ? '✓' : ''}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </fieldset>
    </Sheet>
  );
}

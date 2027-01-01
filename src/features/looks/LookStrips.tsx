import { useEffect, useRef, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/components/ui/cn';
import { FONTS, SIZES, useTextLook } from '@/lib/textLook';
import { useTheme, type Theme } from '@/lib/theme';

const LOOKS: { key: Theme; paint: string }[] = [
  { key: 'basic', paint: '#0f5a4b' },
  { key: 'light', paint: '#ffffff' },
  { key: 'dark', paint: '#242526' },
  { key: 'device', paint: 'linear-gradient(90deg, #242526 50%, #ffffff 50%)' },
];

function Strip({
  title,
  tools,
  onHide,
  children,
}: {
  title: string;
  tools?: ReactNode;
  onHide: () => void;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <section aria-label={title} className="px-3 py-2.5">
      <div className="overflow-hidden rounded-2xl bg-chip pb-2.5">
        <div className="flex items-center gap-1 ps-3.5">
          <h3 className="min-w-0 flex-1 fs-14.5 font-bold">{title}</h3>
          {tools}
          <button
            type="button"
            aria-label={t('theme.hide')}
            onClick={onHide}
            className="grid size-tap shrink-0 place-items-center text-lg text-sub"
          >
            ✕
          </button>
        </div>
        {children}
      </div>
    </section>
  );
}

const CHOICE =
  'rounded-xl border-2 border-transparent bg-surface font-bold aria-pressed:border-air';

/** The look of the app, without the menu. */
export function ThemeStrip({ onHide }: { onHide: () => void }) {
  const { t } = useTranslation();
  const { theme, setTheme } = useTheme();
  return (
    <Strip title={t('theme.title')} onHide={onHide}>
      <div className="grid grid-cols-4 gap-2 px-2.5">
        {LOOKS.map(({ key, paint }) => (
          <button
            key={key}
            type="button"
            aria-pressed={theme === key}
            onClick={() => {
              setTheme(key);
            }}
            className={cn(CHOICE, 'flex h-16 flex-col items-center justify-center gap-1 text-xs')}
          >
            <span
              aria-hidden
              className="size-6 rounded-full border-2 border-sub"
              style={{ background: paint }}
            />
            {t(`theme.${key}`)}
          </button>
        ))}
      </div>
    </Strip>
  );
}

/** The typeface, each written in itself, and the size. */
export function FontStrip({ onHide }: { onHide: () => void }) {
  const { t } = useTranslation();
  const { font, size, setFont, setSize } = useTextLook();
  const row = useRef<HTMLDivElement>(null);
  const at = SIZES.indexOf(size);

  // The one in use is in sight, whole: it may be far along the row.
  useEffect(() => {
    const show = () => {
      const box = row.current;
      const on = box?.querySelector('[aria-pressed="true"]');
      if (!box || !on) return;
      const a = box.getBoundingClientRect();
      const b = on.getBoundingClientRect();
      if (b.left < a.left || b.right > a.right)
        box.scrollLeft += b.left + b.width / 2 - a.left - a.width / 2;
    };
    show();
    // The names take their own widths once their typefaces are here.
    void document.fonts.ready.then(show);
  }, [font, size]);

  const resize = (by: 1 | -1, label: string, look: string) => {
    const to = SIZES[at + by];
    return (
      <button
        type="button"
        aria-label={label}
        disabled={!to}
        onClick={() => {
          if (to) setSize(to);
        }}
        className={cn(
          'mt-1.5 grid size-tap shrink-0 place-items-center rounded-full bg-surface font-extrabold disabled:opacity-45',
          look,
        )}
      >
        <span aria-hidden dir="rtl">
          {by > 0 ? 'أ+' : 'أ-'}
        </span>
      </button>
    );
  };
  return (
    <Strip
      title={t('textLook.title')}
      onHide={onHide}
      tools={
        <>
          {resize(1, t('textLook.bigger'), 'text-lg')}
          {resize(-1, t('textLook.smaller'), 'text-sm')}
        </>
      }
    >
      <div
        ref={row}
        className="flex gap-2 overflow-x-auto px-2.5 pt-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {FONTS.map((f) => (
          <button
            key={f}
            type="button"
            aria-pressed={font === f}
            onClick={() => {
              setFont(f);
            }}
            className={cn(CHOICE, 'h-12 shrink-0 px-4 text-base whitespace-nowrap')}
          >
            <span data-font={f} className={f === 'app' ? 'fw-font-app' : 'font-sans'}>
              {t(`textLook.fonts.${f}`)}
            </span>
          </button>
        ))}
      </div>
    </Strip>
  );
}

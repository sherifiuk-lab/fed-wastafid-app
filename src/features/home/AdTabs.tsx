import { useTranslation } from 'react-i18next';
import { cn } from '@/components/ui/cn';
import { formatCount } from '@/lib/format';
import { NEW_TAB_COLOR } from '@/features/admin/categoryColors';
import type { AdTab } from './adOrder';

/**
 * «نشر» and the ad tabs under «إعلانات اليوم»: «جديد» and one coloured tab per category with its
 * number of ads, the fullest first. Choosing a tab puts its ads first in the strip; choosing it
 * again goes back to the usual order. Scrolls sideways when the tabs don't fit.
 */
export function AdTabs({
  tabs,
  selected,
  onSelect,
  onPublish,
}: {
  tabs: readonly AdTab[];
  selected: string | null;
  onSelect: (id: string) => void;
  onPublish: () => void;
}) {
  const { t } = useTranslation();
  return (
    <div
      role="group"
      aria-label={t('home.ads.tabsLabel')}
      className="overflow-x-auto overscroll-x-contain py-2 ps-2 pe-2 [scrollbar-width:none] [touch-action:pan-x] [&::-webkit-scrollbar]:hidden"
    >
      {/* One joined strip of share-style buttons: no gaps, rounded only at both ends. */}
      <div className="flex w-max overflow-hidden rounded-pill">
        <button
          type="button"
          onClick={onPublish}
          className="inline-flex h-10 shrink-0 items-center bg-primary px-4 text-sm font-semibold whitespace-nowrap text-on-primary"
        >
          + {t('home.ads.publishShort')}
        </button>
        {tabs.map((tab) => {
          const color = tab.color ?? NEW_TAB_COLOR;
          const on = selected === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              aria-pressed={on}
              onClick={() => {
                onSelect(tab.id);
              }}
              style={on ? { backgroundColor: color } : undefined}
              className={cn(
                'inline-flex h-10 shrink-0 items-center gap-1.5 border-s border-surface px-4 text-sm font-semibold whitespace-nowrap',
                on ? 'text-white' : 'bg-chip text-ink hover:bg-chip-hover',
              )}
            >
              {!on ? (
                <span
                  aria-hidden
                  style={{ backgroundColor: color }}
                  className="size-2 rounded-full"
                />
              ) : null}
              {tab.name} <span className="tabular-nums">{formatCount(tab.count)}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

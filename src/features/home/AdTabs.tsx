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
      className="flex items-end gap-1 overflow-x-auto border-b border-line ps-4 pe-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
    >
      <button
        type="button"
        onClick={onPublish}
        className="-mb-px inline-flex h-12 shrink-0 items-center rounded-t-2xl border border-b-0 border-ink bg-ink px-4 text-sm font-bold whitespace-nowrap text-on-ink"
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
            style={
              on
                ? {
                    borderColor: color,
                    backgroundColor: `color-mix(in srgb, ${color} 16%, var(--color-surface))`,
                  }
                : undefined
            }
            className={cn(
              '-mb-px inline-flex h-12 shrink-0 items-center gap-1.5 rounded-t-2xl border border-b-0 px-4 text-sm whitespace-nowrap',
              on
                ? 'font-bold text-ink'
                : 'border-line bg-surface font-semibold text-sub hover:text-ink',
            )}
          >
            <span aria-hidden style={{ backgroundColor: color }} className="size-2 rounded-full" />
            {tab.name} <span className="tabular-nums">{formatCount(tab.count)}</span>
          </button>
        );
      })}
    </div>
  );
}

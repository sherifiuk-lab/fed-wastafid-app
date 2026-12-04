import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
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
      className="flex gap-1 overflow-x-auto ps-4 pe-4 py-1 mb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
    >
      <Button variant="primary" className="me-1 shrink-0" onClick={onPublish}>
        + {t('home.ads.publishShort')}
      </Button>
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
            className={cn(
              "relative inline-flex h-9 shrink-0 items-center gap-1.5 px-2 text-sm whitespace-nowrap after:absolute after:inset-x-0 after:-inset-y-1 after:content-['']",
              on ? 'font-bold text-ink' : 'font-semibold text-sub hover:text-ink',
            )}
          >
            {/* The category's colour: a dot while idle, the bar under the active tab. */}
            <span
              aria-hidden
              style={{ backgroundColor: color }}
              className={cn('size-2 rounded-full', on && 'opacity-0')}
            />
            {tab.name} <span className="tabular-nums">{formatCount(tab.count)}</span>
            <span
              aria-hidden
              style={{ backgroundColor: color }}
              className={cn(
                'absolute inset-x-1 bottom-0 h-[3px] rounded-pill transition-opacity',
                on ? 'opacity-100' : 'opacity-0',
              )}
            />
          </button>
        );
      })}
    </div>
  );
}

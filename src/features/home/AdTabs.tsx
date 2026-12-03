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
      className="flex gap-2 overflow-x-auto ps-4 pe-4 py-1 mb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
    >
      <Button variant="primary" className="shrink-0" onClick={onPublish}>
        + {t('home.ads.publishShort')}
      </Button>
      {tabs.map((tab) => (
        <button
          key={tab.id}
          type="button"
          aria-pressed={selected === tab.id}
          onClick={() => {
            onSelect(tab.id);
          }}
          style={{ backgroundColor: tab.color ?? NEW_TAB_COLOR }}
          className={cn(
            "relative h-9 shrink-0 rounded-chip px-3 text-sm font-semibold whitespace-nowrap text-white after:absolute after:inset-x-0 after:-inset-y-1 after:content-[''] hover:opacity-90",
            'aria-pressed:ring-2 aria-pressed:ring-ink aria-pressed:ring-offset-2 aria-pressed:ring-offset-surface',
          )}
        >
          {tab.name} <span className="tabular-nums">{formatCount(tab.count)}</span>
        </button>
      ))}
    </div>
  );
}

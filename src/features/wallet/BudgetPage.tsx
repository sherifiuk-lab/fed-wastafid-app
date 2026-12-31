import { useBack } from '@/features/shell/scrollMemory';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router';
import { cn } from '@/components/ui/cn';
import { LevelPanel } from '@/features/levels/LevelPanel';
import { MonthPanel } from './MonthPanel';
import { WalletPanel } from './WalletPanel';

const TABS = ['month', 'wallet', 'level'] as const;
type Tab = (typeof TABS)[number];
const ICONS: Record<Tab, string> = { month: '💰', wallet: '👛', level: '📈' };

/**
 * «الميزانية»: everything about earning in one place: this month's money, the member's own wallet
 * («أرباحي»), and their level. `?tab=` picks one, so links open the right one.
 */
export function BudgetPage() {
  const { t } = useTranslation();
  const back = useBack();
  const [params, setParams] = useSearchParams();
  const tab = TABS.find((k) => k === params.get('tab')) ?? 'month';
  const open = (k: Tab) => {
    setParams(k === 'month' ? {} : { tab: k }, { replace: true });
    window.scrollTo(0, 0);
  };

  return (
    <div className="flex min-h-dvh flex-col bg-canvas pb-8">
      <header className="bg-surface pb-3 shadow-sm">
        <div className="flex items-center gap-2 px-2 py-2">
          <button
            type="button"
            aria-label={t('member.back')}
            onClick={back}
            className="grid size-10 place-items-center rounded-full text-2xl hover:bg-chip"
          >
            ›
          </button>
          <h1 className="text-lg font-extrabold">{t('budget.hub.title')}</h1>
        </div>
        <div
          role="tablist"
          aria-label={t('budget.hub.title')}
          className="mx-3 grid grid-cols-3 gap-1 rounded-pill bg-chip p-1"
        >
          {TABS.map((k) => (
            <button
              key={k}
              id={`fw-hub-${k}`}
              type="button"
              role="tab"
              aria-selected={tab === k}
              aria-controls="fw-hub-panel"
              onClick={() => {
                open(k);
              }}
              className={cn(
                'flex h-10 items-center justify-center gap-1.5 rounded-pill text-sm font-extrabold whitespace-nowrap',
                tab === k ? 'bg-brand text-white shadow-sm' : 'text-sub',
              )}
            >
              <span aria-hidden>{ICONS[k]}</span>
              {t(`budget.hub.${k}`)}
            </button>
          ))}
        </div>
      </header>
      <div id="fw-hub-panel" role="tabpanel" aria-labelledby={`fw-hub-${tab}`}>
        {tab === 'month' ? (
          <MonthPanel />
        ) : tab === 'wallet' ? (
          <WalletPanel
            onConditions={() => {
              open('month');
            }}
          />
        ) : (
          <LevelPanel />
        )}
      </div>
    </div>
  );
}

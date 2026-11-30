import { useState } from 'react';
import { useTranslation } from 'react-i18next';

const TABS = ['home', 'tree', 'rewards', 'notifications'] as const;
type Tab = (typeof TABS)[number];

// Phase 0 shell: header + tab bar only, to validate tokens, RTL and the build.
export function App() {
  const { t } = useTranslation();
  const [tab, setTab] = useState<Tab>('home');

  return (
    <div className="min-h-dvh bg-surface text-ink">
      <header className="sticky top-0 z-10 bg-brand pt-[env(safe-area-inset-top)] text-white">
        <div className="flex h-14 items-center gap-2 ps-4 pe-4">
          <h1 className="text-lg font-bold">
            {t('app.name')}{' '}
            <span aria-label={t('app.verified')} role="img">
              ✓
            </span>
          </h1>
        </div>
        <nav aria-label={t('tabs.label')} className="flex">
          {TABS.map((key) => (
            <button
              key={key}
              type="button"
              aria-current={tab === key ? 'page' : undefined}
              onClick={() => {
                setTab(key);
              }}
              className="min-h-tap flex-1 border-b-[3px] border-transparent text-sm font-semibold text-white/75 aria-[current=page]:border-white aria-[current=page]:text-white"
            >
              {t(`tabs.${key}`)}
            </button>
          ))}
        </nav>
      </header>
      <main className="ps-4 pe-4 pt-6 pb-[env(safe-area-inset-bottom)]">
        <h2 className="text-xl font-bold">{t('placeholder.title')}</h2>
        <p className="mt-2 text-base text-sub">{t('placeholder.body')}</p>
      </main>
    </div>
  );
}

import { NavLink, Outlet } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import { Toaster } from '@/components/ui/Toaster';
import { AuthSheet } from '@/features/auth/AuthSheet';
import { usePoints } from '@/features/account/queries';
import { AdLanding } from '@/features/landing/AdLanding';
import { GovernorateGate } from '@/features/profile/GovernorateGate';
import { formatCount } from '@/lib/format';
import { useSession } from '@/state/session';

const TABS = [
  { to: '/', key: 'home' },
  { to: '/tree', key: 'tree' },
  { to: '/rewards', key: 'rewards' },
  { to: '/notifications', key: 'notifications' },
] as const;

function PointsPill() {
  const { t } = useTranslation();
  const points = usePoints();
  return (
    <span
      className="inline-flex h-9 items-center gap-1.5 rounded-pill bg-brand-dark ps-1.5 pe-3 text-sm font-bold"
      aria-label={t('app.points', { count: points })}
    >
      <span
        aria-hidden
        className="grid size-6 place-items-center rounded-full bg-gold text-xs text-gold-ink"
      >
        ★
      </span>
      <span className="tabular-nums">{formatCount(points)}</span>
    </span>
  );
}

export function AppShell() {
  const { t } = useTranslation();
  const account = useSession((s) => s.account);
  const openAuth = useSession((s) => s.openAuth);

  return (
    <div className="min-h-dvh bg-surface text-ink">
      <header className="sticky top-0 z-30 bg-brand pt-[env(safe-area-inset-top)] text-white">
        <div className="mx-auto flex h-14 max-w-2xl items-center gap-2 ps-4 pe-4">
          <h1 className="min-w-0 flex-1 truncate text-lg font-bold">
            {t('app.name')}{' '}
            <span aria-label={t('app.verified')} role="img">
              ✓
            </span>
          </h1>
          {account ? (
            <PointsPill />
          ) : (
            <Button variant="secondary" onClick={() => openAuth()}>
              {t('app.signIn')}
            </Button>
          )}
        </div>
        <nav aria-label={t('tabs.label')} className="mx-auto flex max-w-2xl">
          {TABS.map((tab) => (
            <NavLink
              key={tab.key}
              to={tab.to}
              end={tab.to === '/'}
              className="flex min-h-tap flex-1 items-center justify-center border-b-[3px] border-transparent text-sm font-semibold text-white/80 aria-[current=page]:border-white aria-[current=page]:text-white"
            >
              {t(`tabs.${tab.key}`)}
            </NavLink>
          ))}
        </nav>
      </header>
      <main className="mx-auto max-w-2xl pb-[calc(env(safe-area-inset-bottom)+24px)]">
        <Outlet />
      </main>
      <AdLanding />
      <AuthSheet />
      <GovernorateGate />
      <Toaster />
    </div>
  );
}

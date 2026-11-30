import { useEffect } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import { Toaster } from '@/components/ui/Toaster';
import { AuthSheet } from '@/features/auth/AuthSheet';
import { usePoints } from '@/features/account/queries';
import { AdminLoginSheet } from '@/features/admin/AdminLoginSheet';
import { AdLanding } from '@/features/landing/AdLanding';
import { useNotifications } from '@/features/notifications/queries';
import { startPush } from '@/features/notifications/push';
import { GovernorateGate } from '@/features/profile/GovernorateGate';
import { formatCount } from '@/lib/format';
import { useAdmin } from '@/state/admin';
import { useSession } from '@/state/session';

// Plain white text on the brand green (translucent white fails AA); the active tab gets the bar.
const tabClass =
  'flex min-h-tap flex-1 items-center justify-center border-b-[3px] text-sm text-white';
const inactiveTab = 'border-transparent font-medium';
const activeTab = 'border-white font-bold';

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
  const isAdmin = useAdmin((s) => s.status === 'admin');
  const tabs = isAdmin ? [...TABS, { to: '/admin', key: 'admin' } as const] : TABS;
  const unread = useNotifications().data?.unread ?? 0;
  const navigate = useNavigate();
  const phone = account?.phone;
  // Native push: register this device for the signed-in member.
  useEffect(() => {
    if (phone) void startPush(phone, (route) => void navigate(route));
  }, [phone, navigate]);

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
          {tabs.map((tab) => (
            <NavLink
              key={tab.key}
              to={tab.to}
              end={tab.to === '/'}
              className={({ isActive }) => `${tabClass} ${isActive ? activeTab : inactiveTab}`}
            >
              {tab.key === 'notifications' && unread > 0 ? (
                <>
                  <span className="sr-only">{t('notifications.unreadTab', { count: unread })}</span>
                  <span aria-hidden className="inline-flex items-center gap-1">
                    {t('tabs.notifications')}
                    <span className="grid h-5 min-w-5 place-items-center rounded-full bg-white px-1 text-xs font-bold text-brand tabular-nums">
                      {unread > 99 ? '99+' : unread}
                    </span>
                  </span>
                </>
              ) : (
                t(`tabs.${tab.key}`)
              )}
            </NavLink>
          ))}
        </nav>
      </header>
      <main className="mx-auto max-w-2xl pb-[calc(env(safe-area-inset-bottom)+24px)]">
        <Outlet />
      </main>
      <AdLanding />
      <AuthSheet />
      <AdminLoginSheet />
      <GovernorateGate />
      <Toaster />
    </div>
  );
}

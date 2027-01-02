import { useEffect } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { InstallIcon } from '@/components/icons';
import { Button } from '@/components/ui/Button';
import { Toaster } from '@/components/ui/Toaster';
import { AuthSheet } from '@/features/auth/AuthSheet';
import { OnboardingFollow } from '@/features/follows/OnboardingFollow';
import { usePendingFollow } from '@/features/follows/usePendingFollow';
import { useLevelTracker } from '@/features/levels/tracker';
import { AdminLoginSheet } from '@/features/admin/AdminLoginSheet';
import { AdLanding } from '@/features/landing/AdLanding';
import { useNotifications } from '@/features/notifications/queries';
import { NotificationBell } from '@/features/notifications/NotificationBell';
import { Composer } from '@/features/khawater/Composer';
import { OpenShared } from '@/features/khawater/OpenShared';
import { HomeTop } from '@/features/khawater/HomeTop';
import { StoryCreateSheet } from '@/features/khawater/stories/StoryCreateSheet';
import { leaveRadio } from '@/features/khawater/radio/leave';
import { showAppBadge } from '@/lib/appBadge';
import { startPush } from '@/features/notifications/push';
import { PushAsk } from '@/features/notifications/PushAsk';
import { WebUpdateBanner } from '@/features/install/WebUpdateBanner';
import { LiveUpdateBanner } from '@/features/install/LiveUpdateBanner';
import { ApkPromptSheet } from '@/features/install/ApkPromptSheet';
import { AppUpdateSheet } from '@/features/install/AppUpdateSheet';
import { InstallSheet } from '@/features/install/InstallSheet';
import { useInstall } from '@/features/install/installState';
import { GovernorateGate } from '@/features/profile/GovernorateGate';
import { PhotoGate } from '@/features/profile/PhotoGate';
import { usePhotoMove } from '@/features/profile/usePhotoMove';
import { BirthdayButton } from '@/features/birthday/BirthdayButton';
import { useBirthdayGift } from '@/features/birthday/gift';
import { usePresenceSync } from '@/features/birthday/presence';
import { formatCount } from '@/lib/format';
import { useLiveUpdates } from '@/features/live/useLiveUpdates';
import { useDailyCheckin } from '@/features/engagement/streak';
import { PointsOffSheet } from '@/features/points/SourcesUi';
import { AdvertiserSheets } from '@/features/advertiser/sheets';
import { useAdmin } from '@/state/admin';
import { useSession } from '@/state/session';
import { cn } from '@/components/ui/cn';
import { isCompactHeaderPath } from './compactHeader';
import { RadioButton } from './RadioButton';
import { useScrollMemory } from './scrollMemory';
import { useBalanceChange } from './useBalanceChange';

// The active tab gets the bar.
const tabClass = 'flex min-h-tap flex-1 items-center justify-center border-b-[3px] text-sm';
const inactiveTab = 'border-transparent font-medium';
const activeTab = 'border-air font-bold text-(--fw-tab)';

const TABS = [
  { to: '/khawater', key: 'home' },
  { to: '/ads', key: 'ads' },
  { to: '/tree', key: 'tree' },
  { to: '/rewards', key: 'rewards' },
] as const;

/** My balance; when it moves: a gold glow and a «+3» / «−5» bump. */
function PointsPill() {
  const { t } = useTranslation();
  const { points, key, text } = useBalanceChange();
  return (
    <Link
      to="/points"
      aria-label={t('app.points', { count: points })}
      className={`relative inline-flex h-9 shrink-0 items-center gap-1.5 rounded-pill border-2 border-gold bg-top-chip ps-1 pe-2.5 text-sm font-bold text-on-top hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-on-top after:absolute after:-inset-1 after:content-[''] ${
        text ? 'fw-glow' : ''
      }`}
      key={key}
    >
      <span
        aria-hidden
        className="grid size-6 place-items-center rounded-full bg-gold text-xs text-on-gold"
      >
        ★
      </span>
      <span className="tabular-nums">{formatCount(points)}</span>
      <span aria-hidden className="text-xs opacity-80">
        ‹
      </span>
      {text ? (
        <span
          aria-hidden
          dir="ltr"
          className="fw-bump absolute -top-3 start-0 rounded-pill bg-gold px-1.5 text-xs font-extrabold text-on-gold"
        >
          {text}
        </span>
      ) : null}
    </Link>
  );
}

function InstallButton() {
  const { t } = useTranslation();
  const available = useInstall((s) => s.available);
  const install = useInstall((s) => s.install);
  if (!available) return null;
  return (
    <button
      type="button"
      aria-label={t('app.install')}
      title={t('app.install')}
      onClick={() => void install()}
      className="relative grid size-9 shrink-0 place-items-center rounded-full bg-top-chip text-on-top hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-on-top after:absolute after:-inset-1 after:content-['']"
    >
      <InstallIcon />
    </button>
  );
}

export function AppShell() {
  const { t } = useTranslation();
  const account = useSession((s) => s.account);
  const openAuth = useSession((s) => s.openAuth);
  const isAdmin = useAdmin((s) => s.status === 'admin');
  const tabs = isAdmin ? [...TABS, { to: '/admin', key: 'admin' } as const] : TABS;
  const notifications = useNotifications();
  const unread = notifications.data?.unread ?? 0;
  // The same number on the app icon (installed web app and Android/iOS app).
  const unreadKnown = notifications.isSuccess;
  useEffect(() => {
    if (unreadKnown) showAppBadge(unread);
  }, [unread, unreadKnown]);
  const navigate = useNavigate();
  const { pathname } = useLocation();
  // «الرئيسية» has its own dark top: my photo, my balance and big buttons.
  const home = Boolean(account) && isCompactHeaderPath(pathname);
  const signedIn = Boolean(account);
  useEffect(() => {
    leaveRadio(pathname, signedIn);
  }, [pathname, signedIn]);
  useScrollMemory();
  useLiveUpdates();
  useDailyCheckin();
  usePresenceSync();
  usePhotoMove();
  useBirthdayGift();
  usePendingFollow();
  useLevelTracker();
  const phone = account?.phone;
  // Notifications on the phone, for the signed-in member.
  useEffect(() => {
    if (phone) void startPush(phone, (route) => void navigate(route));
  }, [phone, navigate]);

  return (
    <div className={cn('min-h-dvh text-ink', home ? 'bg-canvas' : 'bg-surface')}>
      {home ? (
        <div className="fw-home fw-safe bg-top pt-[env(safe-area-inset-top)] text-on-top">
          <HomeTop />
          {/* Behind the clock and battery once the row above has scrolled away. */}
          <div className="fixed inset-x-0 top-0 z-30 h-[env(safe-area-inset-top)] bg-(--fw-bar)" />
        </div>
      ) : null}
      <header
        className={cn(
          'fw-home fw-top sticky z-30 bg-top text-on-top',
          home ? 'top-[env(safe-area-inset-top)]' : 'fw-safe top-0 pt-[env(safe-area-inset-top)]',
        )}
      >
        {home ? null : (
          <div className="mx-auto flex h-14 max-w-2xl items-center gap-2 ps-4 pe-4">
            <h1 className="min-w-0 flex-1 truncate text-lg font-bold">{t('app.name')}</h1>
            <InstallButton />
            <RadioButton />
            <NotificationBell />
            <BirthdayButton />
            {account ? (
              <PointsPill />
            ) : (
              <Button variant="secondary" onClick={() => openAuth()}>
                {t('app.signIn')}
              </Button>
            )}
          </div>
        )}
        <nav aria-label={t('tabs.label')} className="mx-auto flex max-w-2xl">
          {tabs.map((tab) => (
            <NavLink
              key={tab.key}
              to={tab.key === 'home' && !account ? '/' : tab.to}
              end={tab.key === 'home'}
              onClick={() => {
                if (home && tab.key === 'home') window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className={({ isActive }) => cn(tabClass, isActive ? activeTab : inactiveTab)}
            >
              {t(`tabs.${tab.key}`)}
              {/* The bell scrolls away with the page; this stays. */}
              {home && tab.key === 'home' && unread > 0 ? (
                <span aria-hidden className="ms-1.5 size-2 rounded-full bg-[#ff4767]" />
              ) : null}
            </NavLink>
          ))}
        </nav>
      </header>
      <main className="mx-auto max-w-2xl pb-[calc(env(safe-area-inset-bottom)+24px)]">
        <Outlet />
      </main>
      <AdLanding />
      <AuthSheet />
      <OnboardingFollow />
      <AdminLoginSheet />
      <GovernorateGate />
      <PhotoGate />
      <InstallSheet />
      <AppUpdateSheet />
      <ApkPromptSheet />
      <PushAsk />
      <WebUpdateBanner />
      <LiveUpdateBanner />
      <AdvertiserSheets />
      <Composer />
      <OpenShared />
      <StoryCreateSheet />
      <PointsOffSheet />
      <Toaster />
    </div>
  );
}

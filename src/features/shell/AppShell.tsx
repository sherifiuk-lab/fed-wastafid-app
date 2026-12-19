import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { InstallIcon } from '@/components/icons';
import { Button } from '@/components/ui/Button';
import { Toaster } from '@/components/ui/Toaster';
import { AuthSheet } from '@/features/auth/AuthSheet';
import { OnboardingFollow } from '@/features/follows/OnboardingFollow';
import { usePendingFollow } from '@/features/follows/usePendingFollow';
import { useLevelTracker } from '@/features/levels/tracker';
import { usePoints } from '@/features/account/queries';
import { AdminLoginSheet } from '@/features/admin/AdminLoginSheet';
import { AdLanding } from '@/features/landing/AdLanding';
import { useNotifications } from '@/features/notifications/queries';
import { NotificationBell } from '@/features/notifications/NotificationBell';
import { Composer } from '@/features/khawater/Composer';
import { StoryCreateSheet } from '@/features/khawater/stories/StoryCreateSheet';
import { leaveRadio } from '@/features/khawater/radio/leave';
import { showAppBadge } from '@/lib/appBadge';
import { startPush } from '@/features/notifications/push';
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

// Plain white text on the brand green (translucent white fails AA); the active tab gets the bar.
const tabClass =
  'flex min-h-tap flex-1 items-center justify-center border-b-[3px] text-sm text-white';
const inactiveTab = 'border-transparent font-medium';
const activeTab = 'border-white font-bold';

const TABS = [
  { to: '/', key: 'home' },
  { to: '/khawater', key: 'khawater' },
  { to: '/tree', key: 'tree' },
  { to: '/rewards', key: 'rewards' },
] as const;

function PointsPill() {
  const { t } = useTranslation();
  const points = usePoints();
  const phone = useSession((s) => s.account?.phone);
  // When the balance changes while the app is open: a gold glow and a «+3» / «−5» bump.
  const last = useRef<{ phone: string | undefined; points: number } | null>(null);
  const [change, setChange] = useState<{ delta: number; key: number } | null>(null);
  useEffect(() => {
    const prev = last.current;
    last.current = { phone, points };
    if (!prev || prev.phone !== phone || prev.points === points) return;
    setChange({ delta: points - prev.points, key: Date.now() });
    const id = window.setTimeout(() => {
      setChange(null);
    }, 2400);
    return () => {
      window.clearTimeout(id);
    };
  }, [points, phone]);
  return (
    <Link
      to="/points"
      aria-label={t('app.points', { count: points })}
      className={`relative inline-flex h-9 shrink-0 items-center gap-1.5 rounded-pill border-2 border-gold bg-brand-dark ps-1 pe-2.5 text-sm font-bold text-white hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white after:absolute after:-inset-1 after:content-[''] ${
        change ? 'fw-glow' : ''
      }`}
      key={change?.key ?? 0}
    >
      <span
        aria-hidden
        className="grid size-6 place-items-center rounded-full bg-gold text-xs text-gold-ink"
      >
        ★
      </span>
      <span className="tabular-nums">{formatCount(points)}</span>
      <span aria-hidden className="text-xs opacity-80">
        ‹
      </span>
      {change ? (
        <span
          aria-hidden
          dir="ltr"
          className="fw-bump absolute -top-3 start-0 rounded-pill bg-gold px-1.5 text-xs font-extrabold text-gold-ink"
        >
          {change.delta > 0 ? `+${formatCount(change.delta)}` : `−${formatCount(-change.delta)}`}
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
      className="relative grid size-9 shrink-0 place-items-center rounded-full bg-brand-dark text-white hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white after:absolute after:-inset-1 after:content-['']"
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
  const compactHeader = Boolean(account) && isCompactHeaderPath(pathname);
  // «إذاعاتي» is only heard inside «خواطر».
  useEffect(() => {
    leaveRadio(pathname);
  }, [pathname]);
  useLiveUpdates();
  useDailyCheckin();
  usePresenceSync();
  usePhotoMove();
  useBirthdayGift();
  usePendingFollow();
  useLevelTracker();
  const phone = account?.phone;
  // Native push: register this device for the signed-in member.
  useEffect(() => {
    if (phone) void startPush(phone, (route) => void navigate(route));
  }, [phone, navigate]);

  return (
    <div className="min-h-dvh bg-surface text-ink">
      <header className="sticky top-0 z-30 bg-brand pt-[env(safe-area-inset-top)] text-white">
        {/* «خواطر» uses the whole screen: only the tabs stay (signed-out visitors keep «دخول»). */}
        <div
          className={cn(
            'mx-auto flex h-14 max-w-2xl items-center gap-2 ps-4 pe-4',
            compactHeader && 'hidden',
          )}
        >
          <h1 className="min-w-0 flex-1 truncate text-lg font-bold">{t('app.name')}</h1>
          <InstallButton />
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
        <nav aria-label={t('tabs.label')} className="mx-auto flex max-w-2xl">
          {tabs.map((tab) => (
            <NavLink
              key={tab.key}
              to={tab.to}
              end={tab.to === '/'}
              className={({ isActive }) => `${tabClass} ${isActive ? activeTab : inactiveTab}`}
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
      <OnboardingFollow />
      <AdminLoginSheet />
      <GovernorateGate />
      <PhotoGate />
      <InstallSheet />
      <AppUpdateSheet />
      <ApkPromptSheet />
      <WebUpdateBanner />
      <LiveUpdateBanner />
      <AdvertiserSheets />
      <Composer />
      <StoryCreateSheet />
      <PointsOffSheet />
      <Toaster />
    </div>
  );
}

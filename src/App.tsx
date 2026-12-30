import { QueryClientProvider } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { createHashRouter, Navigate, RouterProvider } from 'react-router';
import { createQueryClient } from '@/app/queryClient';
import { promptForAccount } from '@/features/auth/promptForAccount';
import { trackIncomingOpen } from '@/features/landing/trackIncomingOpen';
import { loadPage } from '@/lib/chunkError';
import { launchSearch } from '@/lib/native/appLinks';
import { startOnlinePing } from '@/features/home/online';
import { recordVisit } from '@/api/advertisers';
import { useAdmin } from '@/state/admin';
import { AppShell } from '@/features/shell/AppShell';
import { RouteError } from '@/features/shell/RouteError';
import { TreePage } from '@/features/profile/TreePage';
import { HomePage } from '@/features/home/HomePage';
import { NotificationsPage } from '@/features/notifications/NotificationsPage';
import { useSendState } from '@/features/home/sendState';
import { useTree } from '@/state/tree';
import { useSession } from '@/state/session';

const rewardsRoute = (tab: 'prizes' | 'draw' | 'coupons' | 'leaders') => async () => {
  const { RewardsPage } = await loadPage(() => import('@/features/rewards/RewardsPage'));
  return { element: <RewardsPage tab={tab} /> };
};

const advertiserRoute = async () => {
  const { AdvertiserPage } = await loadPage(() => import('@/features/engagement/AdvertiserPage'));
  return { element: <AdvertiserPage /> };
};

const pointsRoute = async () => {
  const { PointsPage } = await loadPage(() => import('@/features/points/PointsPage'));
  return { element: <PointsPage /> };
};

const memberRoute = async () => {
  const { MemberPage } = await loadPage(() => import('@/features/follows/MemberPage'));
  return { element: <MemberPage /> };
};

const followBackRoute = async () => {
  const { FollowBackPage } = await loadPage(() => import('@/features/follows/FollowBackPage'));
  return { element: <FollowBackPage /> };
};
const budgetRoute = async () => {
  const { BudgetPage } = await loadPage(() => import('@/features/wallet/BudgetPage'));
  return { element: <BudgetPage /> };
};
const khawaterRoute = async () => {
  const { KhawaterPage } = await loadPage(() => import('@/features/khawater/KhawaterPage'));
  return { element: <KhawaterPage /> };
};

const postRoute = async () => {
  const { PostPage } = await loadPage(() => import('@/features/khawater/PostPage'));
  return { element: <PostPage /> };
};

const liveRoute = async () => {
  const { LivePage } = await loadPage(() => import('@/features/live/LivePage'));
  return { element: <LivePage /> };
};

const livePages = (page: 'MyLivesPage' | 'LiveSummaryPage' | 'LiveActivityPage') => async () => {
  const pages = await loadPage(() => import('@/features/live/HistoryPage'));
  const Page = pages[page];
  return { element: <Page /> };
};

const adminRoute = async () => {
  const { AdminPage } = await loadPage(() => import('@/features/admin/AdminPage'));
  return { element: <AdminPage /> };
};

/** The app opens on «الرئيسية»; a visitor who has not signed in sees the ads. */
function Start() {
  const signedIn = useSession((s) => Boolean(s.account));
  return signedIn ? <Navigate to="/khawater" replace /> : <HomePage />;
}

// Hash routing keeps the shared-link query string (?r=…&ad=…) on the base URL untouched,
// and works on GitHub Pages and inside Capacitor without server rewrites.
const router = createHashRouter([
  {
    element: <AppShell />,
    // Last resort: the header or tabs themselves crashed.
    errorElement: <RouteError full />,
    children: [
      {
        // A page that crashes shows «حاول تاني» under the header and tabs, not a white screen.
        errorElement: <RouteError />,
        children: [
          { index: true, element: <Start /> },
          { path: 'ads', element: <HomePage /> },
          { path: 'tree', element: <TreePage /> },
          // Loaded on demand: the wheel, confetti and certificate code stay out of the first load.
          { path: 'points', lazy: pointsRoute },
          { path: 'u/:id', lazy: memberRoute },
          { path: 'follow-back', lazy: followBackRoute },
          // Old addresses (notifications, Home buttons): now tabs of «الميزانية».
          { path: 'level', element: <Navigate to="/budget?tab=level" replace /> },
          { path: 'wallet', element: <Navigate to="/budget?tab=wallet" replace /> },
          { path: 'budget', lazy: budgetRoute },
          { path: 'khawater', lazy: khawaterRoute },
          { path: 'khawater/:id', lazy: postRoute },
          { path: 'live/:id', lazy: liveRoute },
          { path: 'my-lives', lazy: livePages('MyLivesPage') },
          { path: 'my-lives/:id', lazy: livePages('LiveSummaryPage') },
          { path: 'live-activity', lazy: livePages('LiveActivityPage') },
          { path: 'admin', lazy: adminRoute },
          { path: 'admin/:section', lazy: adminRoute },
          { path: 'rewards', lazy: rewardsRoute('prizes') },
          { path: 'rewards/draw', lazy: rewardsRoute('draw') },
          { path: 'rewards/draw/:rewardId', lazy: rewardsRoute('draw') },
          { path: 'rewards/coupons', lazy: rewardsRoute('coupons') },
          { path: 'rewards/leaders', lazy: rewardsRoute('leaders') },
          { path: 'advertiser/:id', lazy: advertiserRoute },
          { path: 'notifications', element: <NotificationsPage /> },
          // Any address the app doesn't know (Facebook's «#_=_», an old link) opens the home page.
          { path: '*', element: <Navigate to="/" replace /> },
        ],
      },
    ],
  },
]);

export function App() {
  const [queryClient] = useState(createQueryClient);
  const ready = useSession((s) => s.ready);

  useEffect(() => {
    void launchSearch()
      .then((search) => useSession.getState().hydrate(search))
      .then(async () => {
        const { launch, account } = useSession.getState();
        void trackIncomingOpen(launch, account?.phone ?? null);
        // Restore an admin session first: admins on the admin pages are not asked to join as members.
        await useAdmin.getState().check();
        const admin = useAdmin.getState().status === 'admin';
        if (launch.adminRequested && !admin) {
          useAdmin.getState().openLogin();
          return;
        }
        if (admin || window.location.hash.startsWith('#/admin')) return;
        await promptForAccount();
      })
      .catch((error: unknown) => {
        // The app draws nothing until the session is read: never leave it blank.
        console.error('Start-up failed', error);
        if (!useSession.getState().ready) useSession.setState({ ready: true });
      });
    void useSendState.getState().loadChoice();
  }, []);

  // «أونلاين» on the home page: this device counts while the app is open.
  useEffect(() => startOnlinePing(), []);
  // Every app open (refresh included) adds one to «زائر».
  useEffect(() => {
    void recordVisit().catch(() => undefined);
  }, []);

  // The tree list belongs to the signed-in member.
  const phone = useSession((s) => s.account?.phone ?? null);
  useEffect(() => {
    void useTree.getState().load(phone);
  }, [phone]);

  if (!ready) return null;
  return (
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  );
}

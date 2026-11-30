import { QueryClientProvider } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { createHashRouter, RouterProvider } from 'react-router';
import { accountStatus } from '@/api/account';
import { createQueryClient } from '@/app/queryClient';
import { AppShell } from '@/features/shell/AppShell';
import { TreePage } from '@/features/profile/TreePage';
import { HomePage } from '@/features/home/HomePage';
import { useSendState } from '@/features/home/sendState';
import { PlaceholderPage } from '@/pages/PlaceholderPage';
import { useTree } from '@/state/tree';
import { useSession } from '@/state/session';

// Hash routing keeps the shared-link query string (?r=…&ad=…) on the base URL untouched,
// and works on GitHub Pages and inside Capacitor without server rewrites.
const router = createHashRouter([
  {
    element: <AppShell />,
    children: [
      { index: true, element: <HomePage /> },
      { path: 'tree', element: <TreePage /> },
      { path: 'rewards', element: <PlaceholderPage /> },
      { path: 'notifications', element: <PlaceholderPage /> },
      { path: '*', element: <PlaceholderPage /> },
    ],
  },
]);

/** First launch without a session: ask to sign up, or to log in / secure an old account. */
async function promptForAccount() {
  const { account, legacyPhone, launch, openAuth } = useSession.getState();
  if (account || launch.adminRequested || launch.adId) return;
  if (!legacyPhone) {
    openAuth({ mode: 'signup' });
    return;
  }
  let mode: 'signup' | 'login' | 'secure' = 'login';
  try {
    const status = await accountStatus(legacyPhone);
    mode = !status.exists ? 'signup' : status.hasPin ? 'login' : 'secure';
  } catch {
    // offline: default to login
  }
  openAuth({ mode, phone: legacyPhone });
}

export function App() {
  const [queryClient] = useState(createQueryClient);
  const ready = useSession((s) => s.ready);

  useEffect(() => {
    void useSession.getState().hydrate(window.location.search).then(promptForAccount);
    void useSendState.getState().loadChoice();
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

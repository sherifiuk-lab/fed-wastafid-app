import { accountStatus } from '@/api/account';
import { useSession } from '@/state/session';

/**
 * No session on this device: ask to sign up, or to log in / secure an account the old app
 * remembered. Not while an ad landing or the admin sign-in is showing.
 */
export async function promptForAccount({ afterLanding = false } = {}): Promise<void> {
  const { account, legacyPhone, launch, auth, openAuth } = useSession.getState();
  if (account || auth || launch.adminRequested) return;
  if (launch.adId && !afterLanding) return;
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

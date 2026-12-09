import { create } from 'zustand';
import { useSession } from '@/state/session';

// Photo gate skipped once the time is up: not shown again to that member until the app is reopened.
export const useSkipped = create<{ phone: string | null }>()(() => ({ phone: null }));

/** True while the photo gate (or the governorate gate before it) is holding the member. */
export function useGateOpen(): boolean {
  const account = useSession((s) => s.account);
  const skipped = useSkipped((s) => s.phone);
  return Boolean(
    account && (!account.governorate || (!account.avatar && skipped !== account.phone)),
  );
}

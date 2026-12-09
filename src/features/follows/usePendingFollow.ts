import { useEffect } from 'react';
import { followMember } from '@/api/follows';
import { useSession } from '@/state/session';
import { takePendingFollow } from './onboarding';
import { useRefreshFollows } from './queries';

/** After signing in from a shared profile («سجّل وتابع»): follow that member once. */
export function usePendingFollow() {
  const phone = useSession((s) => s.account?.phone);
  const refresh = useRefreshFollows();
  useEffect(() => {
    if (!phone) return;
    const id = takePendingFollow();
    if (!id) return;
    void followMember(phone, id, true)
      .then(() => refresh())
      .catch(() => {
        /* blocked or gone: nothing to do */
      });
  }, [phone, refresh]);
}

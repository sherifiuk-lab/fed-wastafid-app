import { MutationCache, QueryCache, QueryClient } from '@tanstack/react-query';
import { isSessionExpired } from '@/api/errors';
import i18n from '@/i18n';
import { useSession } from '@/state/session';

/** Any call that hits an expired/foreign session signs the device out and asks to log in again. */
function onError(error: unknown) {
  if (!isSessionExpired(error)) return;
  const { account, signOut, openAuth } = useSession.getState();
  if (!account) return;
  signOut();
  openAuth({ mode: 'login', phone: account.phone, notice: i18n.t('errors.sessionExpired') });
}

export function createQueryClient() {
  return new QueryClient({
    queryCache: new QueryCache({ onError }),
    mutationCache: new MutationCache({ onError }),
    defaultOptions: {
      queries: {
        retry: (count, error) => !isSessionExpired(error) && count < 2,
        refetchOnWindowFocus: true,
      },
    },
  });
}

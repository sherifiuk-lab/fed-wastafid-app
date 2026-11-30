import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { logoutSession } from '@/api/account';
import { stopPush } from '@/features/notifications/push';
import { Button } from '@/components/ui/Button';
import { Sheet } from '@/components/ui/Sheet';
import { toast } from '@/components/ui/toast';
import { useSession } from '@/state/session';

export function LogoutSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const signOut = useSession((s) => s.signOut);
  const [busy, setBusy] = useState(false);

  const logout = async () => {
    setBusy(true);
    // Sign out locally even if the server call fails (offline): the token is forgotten either way.
    await stopPush();
    await logoutSession().catch(() => undefined);
    signOut();
    queryClient.clear();
    setBusy(false);
    onClose();
    toast(t('profile.loggedOut'));
  };

  return (
    <Sheet
      open={open}
      onOpenChange={(o) => !o && onClose()}
      title={t('profile.logoutTitle')}
      description={t('profile.logoutBody')}
    >
      <div className="flex gap-2 pb-2">
        <Button
          variant="primary"
          size="lg"
          className="flex-1"
          disabled={busy}
          onClick={() => void logout()}
        >
          {t('profile.logoutConfirm')}
        </Button>
        <Button size="lg" className="flex-1" onClick={onClose}>
          {t('common.cancel')}
        </Button>
      </div>
    </Sheet>
  );
}

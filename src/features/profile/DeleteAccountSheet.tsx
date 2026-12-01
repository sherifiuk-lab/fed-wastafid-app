import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { deleteMyAccount } from '@/api/account';
import { Button } from '@/components/ui/Button';
import { TextField } from '@/components/ui/Field';
import { Sheet } from '@/components/ui/Sheet';
import { toast } from '@/components/ui/toast';
import { useErrorText } from '@/features/account/useErrorText';
import { stopPush } from '@/features/notifications/push';
import { useSession } from '@/state/session';

/** Google Play: members can delete their account and data from inside the app. */
export function DeleteAccountSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const errorText = useErrorText();
  const queryClient = useQueryClient();
  const phone = useSession((s) => s.account?.phone);
  const signOut = useSession((s) => s.signOut);
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);

  const close = () => {
    setPin('');
    setError(undefined);
    onClose();
  };

  const remove = async () => {
    if (!phone) return;
    if (!/^\d{4,6}$/.test(pin)) {
      setError(t('auth.validation.pin4'));
      return;
    }
    setBusy(true);
    try {
      await deleteMyAccount(phone, pin);
      await stopPush().catch(() => undefined);
      signOut();
      queryClient.clear();
      close();
      toast(t('profile.deleted'));
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet
      open={open}
      onOpenChange={(o) => !o && close()}
      title={t('profile.deleteTitle')}
      description={t('profile.deleteBody')}
    >
      <form
        noValidate
        className="flex flex-col gap-4 pb-2"
        onSubmit={(e) => {
          e.preventDefault();
          void remove();
        }}
      >
        <TextField
          label={t('profile.deletePin')}
          type="password"
          inputMode="numeric"
          dir="ltr"
          autoComplete="off"
          maxLength={6}
          value={pin}
          error={error}
          onChange={(e) => {
            setPin(e.target.value.replace(/\D/g, ''));
            setError(undefined);
          }}
        />
        <div className="flex gap-2">
          <Button type="submit" variant="danger" size="lg" className="flex-1" disabled={busy}>
            {t('profile.deleteConfirm')}
          </Button>
          <Button size="lg" className="flex-1" onClick={close}>
            {t('common.cancel')}
          </Button>
        </div>
      </form>
    </Sheet>
  );
}

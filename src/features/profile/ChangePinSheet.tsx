import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { changePin } from '@/api/account';
import { Button } from '@/components/ui/Button';
import { TextField } from '@/components/ui/Field';
import { Sheet } from '@/components/ui/Sheet';
import { toast } from '@/components/ui/toast';
import { useErrorText } from '@/features/account/useErrorText';
import {
  changePinSchema,
  type ChangePinInput,
  type ChangePinValues,
} from '@/features/auth/schemas';
import { useSession } from '@/state/session';

const numeric = {
  type: 'password',
  inputMode: 'numeric',
  dir: 'ltr',
  autoComplete: 'off',
} as const;

export function ChangePinSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const errorText = useErrorText();
  const phone = useSession((s) => s.account?.phone);
  const form = useForm<ChangePinInput, unknown, ChangePinValues>({
    resolver: zodResolver(changePinSchema),
    defaultValues: { current: '', pin: '', confirm: '' },
  });
  const { errors, isSubmitting } = form.formState;

  const submit = form.handleSubmit(async (v) => {
    if (!phone) return;
    try {
      await changePin(phone, v.current, v.pin);
      toast(t('profile.pinChanged'));
      form.reset();
      onClose();
    } catch (e) {
      form.setError('current', { message: errorText(e) });
    }
  });

  const err = (m?: string) => (m ? t(m as 'auth.validation.pin4', { defaultValue: m }) : undefined);

  return (
    <Sheet open={open} onOpenChange={(o) => !o && onClose()} title={t('profile.changePinTitle')}>
      <form noValidate onSubmit={(e) => void submit(e)} className="flex flex-col gap-4 pb-2">
        <TextField
          label={t('profile.currentPin')}
          maxLength={6}
          {...numeric}
          error={err(errors.current?.message)}
          {...form.register('current')}
        />
        <TextField
          label={t('auth.newPin')}
          maxLength={4}
          {...numeric}
          error={err(errors.pin?.message)}
          {...form.register('pin')}
        />
        <TextField
          label={t('auth.confirmPin')}
          maxLength={4}
          {...numeric}
          error={err(errors.confirm?.message)}
          {...form.register('confirm')}
        />
        <Button type="submit" variant="primary" size="lg" block disabled={isSubmitting}>
          {isSubmitting ? t('common.saving') : t('common.save')}
        </Button>
      </form>
    </Sheet>
  );
}

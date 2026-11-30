import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { updateMyProfile } from '@/api/account';
import { Button } from '@/components/ui/Button';
import { SelectField, TextField } from '@/components/ui/Field';
import { Sheet } from '@/components/ui/Sheet';
import { toast, toastError } from '@/components/ui/toast';
import { useErrorText } from '@/features/account/useErrorText';
import { profileSchema, type ProfileInput } from '@/features/auth/schemas';
import { governorateOptions } from '@/lib/governorates';
import { useSession } from '@/state/session';

export function EditProfileSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const errorText = useErrorText();
  const account = useSession((s) => s.account);
  const update = useSession((s) => s.update);
  const form = useForm<ProfileInput>({
    resolver: zodResolver(profileSchema),
    values: { name: account?.name ?? '', governorate: account?.governorate ?? '' },
  });
  const { errors, isSubmitting } = form.formState;

  const submit = form.handleSubmit(async (v) => {
    if (!account) return;
    try {
      await updateMyProfile(account.phone, v.name, v.governorate);
      update({ name: v.name.trim(), governorate: v.governorate });
      toast(t('profile.saved'));
      onClose();
    } catch (e) {
      toastError(errorText(e));
    }
  });

  const err = (m?: string) => (m ? t(m as 'auth.validation.name') : undefined);

  return (
    <Sheet open={open} onOpenChange={(o) => !o && onClose()} title={t('profile.editTitle')}>
      <form noValidate onSubmit={(e) => void submit(e)} className="flex flex-col gap-4 pb-2">
        <TextField
          label={t('auth.name')}
          error={err(errors.name?.message)}
          {...form.register('name')}
        />
        <SelectField
          label={t('auth.governorate')}
          placeholder={t('auth.chooseGovernorate')}
          options={governorateOptions(account?.governorate)}
          error={err(errors.governorate?.message)}
          {...form.register('governorate')}
        />
        <Button type="submit" variant="primary" size="lg" block disabled={isSubmitting}>
          {isSubmitting ? t('common.saving') : t('common.save')}
        </Button>
      </form>
    </Sheet>
  );
}

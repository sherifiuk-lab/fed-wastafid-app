import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { setMyAvatar } from '@/api/account';
import { toast, toastError } from '@/components/ui/toast';
import { useErrorText } from '@/features/account/useErrorText';
import { imageFileToAvatarPair } from '@/lib/image';
import { useSession } from '@/state/session';

/**
 * Picking and saving my profile photo: resized on the device to a 128px thumbnail and a 512px
 * copy, saved together. `onSaved` runs after a successful save.
 */
export function useAvatarUpload(onSaved?: () => void) {
  const { t } = useTranslation();
  const errorText = useErrorText();
  const account = useSession((s) => s.account);
  const update = useSession((s) => s.update);
  const [busy, setBusy] = useState(false);

  const save = async (dataUrl: string, bigDataUrl = '') => {
    if (!account) return;
    setBusy(true);
    try {
      await setMyAvatar(account.phone, dataUrl, bigDataUrl);
      update({ avatar: dataUrl });
      toast(t('profile.photoSaved'));
      onSaved?.();
    } catch (e) {
      toastError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      const { small, big } = await imageFileToAvatarPair(file);
      await save(small, big);
    } catch (e) {
      const tooLarge = e instanceof Error && e.message === 'image-too-large';
      toastError(t(tooLarge ? 'errors.imageTooLarge' : 'errors.imageUnreadable'));
    }
  };

  return { busy, save, onFile };
}

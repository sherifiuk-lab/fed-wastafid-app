import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { setMyAvatarFiles, uploadAvatarFile } from '@/api/account';
import { toast, toastError } from '@/components/ui/toast';
import { useErrorText } from '@/features/account/useErrorText';
import { imageToAvatarFiles } from '@/lib/image';
import { useSession } from '@/state/session';

/** Uploads both copies of a photo and gives back their addresses (thumbnail, big copy). */
export async function uploadAvatar(phone: string, source: Blob): Promise<[string, string]> {
  const files = await imageToAvatarFiles(source);
  return Promise.all([
    uploadAvatarFile(phone, files.small, files.ext),
    files.big ? uploadAvatarFile(phone, files.big, files.ext) : Promise.resolve(''),
  ]);
}

/**
 * Picking and saving my profile photo: made square on the device (a 128px thumbnail and a
 * 512px copy, WebP), uploaded as files, then saved together. `onSaved` runs after a save.
 */
export function useAvatarUpload(onSaved?: () => void) {
  const { t } = useTranslation();
  const errorText = useErrorText();
  const account = useSession((s) => s.account);
  const update = useSession((s) => s.update);
  const [busy, setBusy] = useState(false);

  /** Saves already uploaded addresses ('' removes the photo). */
  const save = async (url: string, hdUrl = '') => {
    if (!account) return;
    setBusy(true);
    try {
      await setMyAvatarFiles(account.phone, url, hdUrl);
      update({ avatar: url });
      toast(t('profile.photoSaved'));
      onSaved?.();
    } catch (e) {
      toastError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const onFile = async (file: File | undefined) => {
    if (!file || !account) return;
    setBusy(true);
    let urls: [string, string];
    try {
      urls = await uploadAvatar(account.phone, file);
    } catch (e) {
      setBusy(false);
      toastError(
        e instanceof Error && e.message === 'image-unreadable'
          ? t('errors.imageUnreadable')
          : e instanceof DOMException || e instanceof TypeError
            ? t('errors.imageUnreadable')
            : errorText(e),
      );
      return;
    }
    await save(...urls);
  };

  return { busy, save, onFile };
}

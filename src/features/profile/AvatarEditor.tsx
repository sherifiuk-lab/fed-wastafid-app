import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { setMyAvatar } from '@/api/account';
import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { toast, toastError } from '@/components/ui/toast';
import { useErrorText } from '@/features/account/useErrorText';
import { imageFileToAvatarPair } from '@/lib/image';
import { useSession } from '@/state/session';

/** Profile photo: resized on the device to a 128px thumbnail and a 512px copy, saved together. */
export function AvatarEditor({ inSheet = false }: { inSheet?: boolean }) {
  const { t } = useTranslation();
  const errorText = useErrorText();
  const account = useSession((s) => s.account);
  const update = useSession((s) => s.update);
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  if (!account) return null;

  const save = async (dataUrl: string, bigDataUrl = '') => {
    setBusy(true);
    try {
      await setMyAvatar(account.phone, dataUrl, bigDataUrl);
      update({ avatar: dataUrl });
      toast(t('profile.photoSaved'));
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

  return (
    <div className="flex flex-col items-center gap-2">
      <button
        type="button"
        disabled={busy}
        onClick={() => input.current?.click()}
        aria-label={t('profile.photo')}
        className="rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
      >
        <Avatar name={account.name} seed={account.phone} src={account.avatar} size={88} />
      </button>
      <input
        ref={input}
        type="file"
        accept="image/*"
        aria-label={t('profile.photoLabel')}
        className="sr-only"
        tabIndex={-1}
        onChange={(e) => {
          void onFile(e.target.files?.[0]);
          e.target.value = '';
        }}
      />
      {inSheet && account.avatar ? (
        <Button variant="ghost" disabled={busy} onClick={() => void save('')}>
          {t('profile.removePhoto')}
        </Button>
      ) : null}
      {!inSheet && !account.avatar ? (
        <Button disabled={busy} onClick={() => input.current?.click()}>
          {t('profile.addPhoto')}
        </Button>
      ) : null}
    </div>
  );
}

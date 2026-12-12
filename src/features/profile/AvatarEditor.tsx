import { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { useSession } from '@/state/session';
import { useAvatarUpload } from './useAvatarUpload';

/** Profile photo: tap it to pick a new one. */
export function AvatarEditor({ inSheet = false }: { inSheet?: boolean }) {
  const { t } = useTranslation();
  const account = useSession((s) => s.account);
  const input = useRef<HTMLInputElement>(null);
  const { busy, save, onFile } = useAvatarUpload();

  if (!account) return null;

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

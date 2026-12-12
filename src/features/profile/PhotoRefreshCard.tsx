import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { getMyPhotoIsOld } from '@/api/account';
import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { storage } from '@/lib/storage';
import { useSession } from '@/state/session';
import { useAvatarUpload } from './useAvatarUpload';

const DISMISS_KEY = 'fw_photo_refresh_dismissed';
/** «بعدين» hides the card for a week. */
const SNOOZE_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * One quiet card on Home for members whose photo predates the sharp copy: only a blurry 128px
 * thumbnail was kept, so a new upload is the only way to make it clear.
 */
export function PhotoRefreshCard() {
  const { t } = useTranslation();
  const account = useSession((s) => s.account);
  const phone = account?.phone ?? '';
  const queryClient = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const [snoozed, setSnoozed] = useState(true);
  const key = ['photo-is-old', phone] as const;
  const q = useQuery({
    queryKey: key,
    queryFn: () => getMyPhotoIsOld(phone),
    enabled: Boolean(phone && account?.avatar),
    staleTime: Infinity,
    retry: false,
  });
  const { busy, onFile } = useAvatarUpload(() => {
    queryClient.setQueryData(key, false);
  });

  useEffect(() => {
    let cancelled = false;
    void storage.get<{ phone: string; until: number }>(DISMISS_KEY).then((saved) => {
      if (!cancelled)
        setSnoozed(Boolean(saved && saved.phone === phone && saved.until > Date.now()));
    });
    return () => {
      cancelled = true;
    };
  }, [phone]);

  if (!account || !account.avatar || snoozed || q.data !== true) return null;
  return (
    <section className="flex items-center gap-3 ps-4 pe-4 py-3">
      <Avatar name={account.name} seed={account.phone} src={account.avatar} size={40} />
      <div className="min-w-0 flex-1">
        <h2 className="text-sm font-bold">{t('profile.refreshTitle')}</h2>
        <p className="text-xs text-sub">{t('profile.refreshBody')}</p>
      </div>
      <div className="flex shrink-0 flex-col gap-1">
        <Button variant="primary" disabled={busy} onClick={() => input.current?.click()}>
          {t('profile.refreshButton')}
        </Button>
        <button
          type="button"
          className="relative text-xs text-sub underline after:absolute after:-inset-2 after:content-['']"
          onClick={() => {
            setSnoozed(true);
            void storage.set(DISMISS_KEY, { phone, until: Date.now() + SNOOZE_MS });
          }}
        >
          {t('profile.refreshLater')}
        </button>
      </div>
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
    </section>
  );
}

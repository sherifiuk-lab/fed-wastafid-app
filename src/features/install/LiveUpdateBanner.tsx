import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import { useLiveUpdate } from '@/lib/liveUpdate';

/** Android/iOS app: a newer version of the screens is downloaded; one tap switches to it. */
export function LiveUpdateBanner() {
  const { t } = useTranslation();
  const ready = useLiveUpdate((s) => s.ready);
  const apply = useLiveUpdate((s) => s.apply);
  const [later, setLater] = useState<string | null>(null);
  if (!ready || later === ready) return null;
  return (
    <div
      role="status"
      className="fixed inset-x-3 bottom-3 z-50 mx-auto flex max-w-md items-center gap-2 rounded-xl bg-ink p-3 text-on-ink shadow-lg"
    >
      <p className="flex-1 text-sm font-semibold">{t('install.liveUpdate.text')}</p>
      <Button onClick={() => apply?.()}>{t('install.liveUpdate.now')}</Button>
      <Button
        className="bg-transparent! text-on-ink!"
        size="sm"
        onClick={() => {
          setLater(ready);
        }}
      >
        {t('install.later')}
      </Button>
    </div>
  );
}

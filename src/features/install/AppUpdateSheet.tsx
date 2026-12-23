import { App } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { getLatestAndroidApp, type LatestAndroidApp } from '@/api/appRelease';
import { Button } from '@/components/ui/Button';
import { Sheet } from '@/components/ui/Sheet';
import { getAppFlavor } from '@/lib/appFlavor';
import { openExternal } from '@/lib/whatsapp';
import { APP_OFFER_AFTER_MS, dialogOpen, markShown, shownThisOpening } from './promptQuiet';

const KEY = 'fw-app-update-shown';

/** Only the Android app downloaded from the site: Google Play updates its own copy. */
const checksForUpdates = async () =>
  Capacitor.getPlatform() === 'android' &&
  ((await getAppFlavor()).channel === 'site' || import.meta.env.VITE_ANDROID_CHANNEL === 'site');

/**
 * "A new version is out" in the Android app downloaded from rontab.com: seconds after it opens,
 * once every opening until the phone has the newest one.
 */
export function AppUpdateSheet() {
  const { t } = useTranslation();
  const [update, setUpdate] = useState<LatestAndroidApp | null>(null);

  useEffect(() => {
    if (shownThisOpening(KEY)) return;
    let timer = 0;
    const run = { cancelled: false };
    void (async () => {
      if (!(await checksForUpdates())) return;
      const [info, latest] = await Promise.all([
        App.getInfo().catch(() => null),
        getLatestAndroidApp(),
      ]);
      if (run.cancelled || !info || !latest) return;
      if (latest.versionCode <= Number(info.build)) return;
      const show = () => {
        if (dialogOpen()) timer = window.setTimeout(show, 3000);
        else {
          markShown(KEY);
          setUpdate(latest);
        }
      };
      timer = window.setTimeout(show, APP_OFFER_AFTER_MS);
    })();
    return () => {
      run.cancelled = true;
      window.clearTimeout(timer);
    };
  }, []);

  const later = () => {
    setUpdate(null);
  };

  return (
    <Sheet
      open={Boolean(update)}
      onOpenChange={(o) => !o && later()}
      title={t('update.title')}
      description={t('update.body', { version: update?.versionName ?? '' })}
    >
      {update?.notes ? <p className="mb-4 whitespace-pre-line text-sm">{update.notes}</p> : null}
      <div className="flex gap-2 pb-2">
        <Button
          variant="primary"
          size="lg"
          className="flex-1"
          onClick={() => {
            if (update) openExternal(update.url);
            later();
          }}
        >
          {t('update.download')}
        </Button>
        <Button size="lg" className="flex-1" onClick={later}>
          {t('update.later')}
        </Button>
      </div>
    </Sheet>
  );
}

import { App } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { getLatestAndroidApp, type LatestAndroidApp } from '@/api/appRelease';
import { Button } from '@/components/ui/Button';
import { Sheet } from '@/components/ui/Sheet';
import { getAppFlavor } from '@/lib/appFlavor';
import { openExternal } from '@/lib/whatsapp';

const SEEN_KEY = 'fw-update-later';

/** Only the Android app downloaded from the site: Google Play updates its own copy. */
const checksForUpdates = async () =>
  Capacitor.getPlatform() === 'android' &&
  ((await getAppFlavor()).channel === 'site' || import.meta.env.VITE_ANDROID_CHANNEL === 'site');

/** "A new version is out" in the Android app downloaded from rontab.com. */
export function AppUpdateSheet() {
  const { t } = useTranslation();
  const [update, setUpdate] = useState<LatestAndroidApp | null>(null);

  useEffect(() => {
    const run = { cancelled: false };
    void (async () => {
      if (!(await checksForUpdates())) return;
      const [info, latest] = await Promise.all([
        App.getInfo().catch(() => null),
        getLatestAndroidApp(),
      ]);
      if (run.cancelled || !info || !latest) return;
      let later = '';
      try {
        later = localStorage.getItem(SEEN_KEY) ?? '';
      } catch {
        // storage blocked: ask every time
      }
      if (latest.versionCode > Number(info.build) && later !== String(latest.versionCode)) {
        setUpdate(latest);
      }
    })();
    return () => {
      run.cancelled = true;
    };
  }, []);

  const later = () => {
    try {
      if (update) localStorage.setItem(SEEN_KEY, String(update.versionCode));
    } catch {
      // nothing to remember
    }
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
            setUpdate(null);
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

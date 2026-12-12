import { App } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { getLatestAndroidApp } from '@/api/appRelease';
import { toast, toastError } from '@/components/ui/toast';
import i18n from '@/i18n';
import { getAppFlavor } from '@/lib/appFlavor';
import { checkNow } from '@/lib/liveUpdate';
import { refreshSite } from '@/lib/refreshSite';
import { openExternal } from '@/lib/whatsapp';

/**
 * «🔄 حدّث التطبيق» on a Home card, for members already in the app (or the site added to the home
 * screen). Android app from rontab.com with a newer APK out: opens the download. Otherwise looks
 * for new screens (live update) and says what it found, like «دوّر على تحديث» in the menu.
 */
export async function updateApp(): Promise<void> {
  const t = i18n.t.bind(i18n);
  if (!Capacitor.isNativePlatform()) {
    await refreshSite();
    return;
  }
  if (Capacitor.getPlatform() === 'android' && (await getAppFlavor()).channel === 'site') {
    const [info, latest] = await Promise.all([
      App.getInfo().catch(() => null),
      getLatestAndroidApp(),
    ]);
    if (info && latest && latest.versionCode > Number(info.build)) {
      openExternal(latest.url);
      return;
    }
  }
  const r = await checkNow();
  if (r === 'ready') toast(t('install.liveUpdate.downloading'));
  else if (r === 'failed') toastError(t('install.liveUpdate.failed'));
  else toast(t('install.liveUpdate.latest'));
}

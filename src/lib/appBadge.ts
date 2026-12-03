import { Capacitor } from '@capacitor/core';
import { PushNotifications } from '@capacitor/push-notifications';
import { Badge } from '@capawesome/capacitor-badge';

/**
 * The number on the app icon. The installed web app sets it itself (Badging API, where the
 * browser supports it); the Android/iOS app gets it with each push (push-dispatch), and it is
 * cleared here by removing the delivered notifications once the member has read them.
 */
export function showAppBadge(unread: number): void {
  try {
    // Older browsers don't have the Badging API at all.
    if (!('setAppBadge' in navigator)) throw new Error('no badge');
    if (unread > 0) void navigator.setAppBadge(unread).catch(() => undefined);
    else void navigator.clearAppBadge().catch(() => undefined);
  } catch {
    // not supported: nothing to show
  }
  if (!Capacitor.isNativePlatform()) return;
  // The number on the Android launcher icon (Samsung, Xiaomi, Huawei, Oppo… through
  // ShortcutBadger); pushes also carry it while the app is closed.
  void Badge.isSupported()
    .then(({ isSupported }) =>
      isSupported ? (unread > 0 ? Badge.set({ count: unread }) : Badge.clear()) : undefined,
    )
    .catch(() => undefined);
  if (unread === 0) {
    void PushNotifications.removeAllDeliveredNotifications().catch(() => undefined);
  }
}

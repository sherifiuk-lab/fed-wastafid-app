import { Capacitor } from '@capacitor/core';
import { PushNotifications } from '@capacitor/push-notifications';
import { registerPushToken, unregisterPushToken } from '@/api/notifications';
import { getAppFlavor } from '@/lib/appFlavor';
import { storage } from '@/lib/storage';

const TOKEN_KEY = 'fw_push_token';
let started = false;

/**
 * Native app only (Android/iOS via FCM): asks permission once, saves the device token for this
 * member, and opens the right screen when a push is tapped. Only in builds made with Firebase
 * (the version name says «+push», or VITE_NATIVE_PUSH=true in older builds); members still get
 * every notification in the Notifications tab.
 */
export async function startPush(phone: string, navigate: (route: string) => void): Promise<void> {
  if (!Capacitor.isNativePlatform() || started) return;
  started = true;
  const flavor = await getAppFlavor();
  if (!flavor.push && import.meta.env.VITE_NATIVE_PUSH !== 'true') {
    started = false;
    return;
  }
  const platform = Capacitor.getPlatform() === 'ios' ? 'ios' : 'android';

  await PushNotifications.addListener('registration', ({ value }) => {
    void storage.set(TOKEN_KEY, value);
    void registerPushToken(phone, value, platform).catch(() => undefined);
  });
  await PushNotifications.addListener('pushNotificationActionPerformed', ({ notification }) => {
    const route = (notification.data as { route?: unknown } | undefined)?.route;
    navigate(typeof route === 'string' && route.startsWith('/') ? route : '/notifications');
  });

  if (platform === 'android') {
    await PushNotifications.createChannel({
      id: 'fw-default',
      name: 'فيد واستفيد',
      importance: 4,
      sound: 'default',
    }).catch(() => undefined);
  }
  let permission = await PushNotifications.checkPermissions();
  if (permission.receive === 'prompt' || permission.receive === 'prompt-with-rationale') {
    permission = await PushNotifications.requestPermissions();
  }
  if (permission.receive === 'granted') await PushNotifications.register();
}

/** Called on logout: this device stops receiving the member's pushes. */
export async function stopPush(): Promise<void> {
  const token = await storage.get<string>(TOKEN_KEY);
  if (!token) return;
  await unregisterPushToken(token).catch(() => undefined);
  await storage.remove(TOKEN_KEY);
}

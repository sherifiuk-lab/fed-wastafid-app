import { Capacitor } from '@capacitor/core';
import { PushNotifications } from '@capacitor/push-notifications';
import { pushOpened, registerPushToken, unregisterPushToken } from '@/api/notifications';
import { isIos } from '@/features/install/installState';
import { getAppFlavor } from '@/lib/appFlavor';
import { storage } from '@/lib/storage';
import { listenWeb, subscribeWeb, unsubscribeWeb, webPushState, type PushState } from './webPush';

const TOKEN_KEY = 'fw_push_token';
/** Turned off for this device in ⚙️ (the phone's own permission stays). */
const OFF_KEY = 'fw_push_off';

let member = '';
let go: (route: string) => void = () => undefined;
let listening = false;

const native = () => Capacitor.isNativePlatform();
/** Only app builds made with Firebase can receive (the version name says «+push»). */
const appCan = async () =>
  (await getAppFlavor()).push || import.meta.env.VITE_NATIVE_PUSH === 'true';
const isOff = async () => (await storage.get<boolean>(OFF_KEY)) === true;

function opened(id: string, route: string | null) {
  if (id && member) void pushOpened(member, id).catch(() => undefined);
  if (route) go(route);
}

async function save(token: string, platform: 'android' | 'ios' | 'web') {
  await storage.set(TOKEN_KEY, token);
  await registerPushToken(member, token, platform);
}

async function listen() {
  if (listening) return;
  listening = true;
  if (!native()) {
    listenWeb(opened);
    return;
  }
  const platform = Capacitor.getPlatform() === 'ios' ? 'ios' : 'android';
  await PushNotifications.addListener('registration', ({ value }) => {
    void save(value, platform).catch(() => undefined);
  });
  await PushNotifications.addListener('pushNotificationActionPerformed', ({ notification }) => {
    const data = notification.data as { route?: unknown; id?: unknown } | undefined;
    const route = data?.route;
    opened(
      typeof data?.id === 'string' ? data.id : '',
      typeof route === 'string' && route.startsWith('/') ? route : '/notifications',
    );
  });
  if (platform === 'android')
    await PushNotifications.createChannel({
      id: 'fw-default',
      name: 'فيد واستفيد',
      importance: 4,
      sound: 'default',
    }).catch(() => undefined);
}

/**
 * On opening the app or the site, for the signed-in member: opens the right screen when a
 * notification is tapped, and keeps this device's address fresh if it is already allowed. The Android
 * app asks here, as it always did; on the site PushAsk does, after the member did something worth
 * hearing back about.
 */
export async function startPush(phone: string, navigate: (route: string) => void): Promise<void> {
  member = phone;
  go = navigate;
  if (native() && !(await appCan())) return;
  await listen();
  const state = await pushState();
  if (state === 'on' || (native() && state === 'off' && !(await isOff())))
    await turnOnPush().catch(() => false);
}

export async function pushState(): Promise<PushState> {
  let state: PushState;
  if (native()) {
    if (!(await appCan())) return 'none';
    const { receive } = await PushNotifications.checkPermissions();
    state = receive === 'granted' ? 'on' : receive === 'denied' ? 'blocked' : 'off';
  } else state = await webPushState();
  return state === 'on' && (await isOff()) ? 'off' : state;
}

/** From a tap: asks the phone if needed. False: not allowed. */
export async function turnOnPush(): Promise<boolean> {
  if (native()) {
    let { receive } = await PushNotifications.checkPermissions();
    if (receive !== 'granted') ({ receive } = await PushNotifications.requestPermissions());
    if (receive !== 'granted') return false;
    await storage.remove(OFF_KEY);
    await PushNotifications.register();
    return true;
  }
  const token = await subscribeWeb();
  if (!token) return false;
  await storage.remove(OFF_KEY);
  await save(token, isIos() ? 'ios' : 'web');
  return true;
}

/** This device stops receiving; the member's other devices go on. */
export async function turnOffPush(): Promise<void> {
  await storage.set(OFF_KEY, true);
  await stopPush();
}

/** Also on logout: this device stops receiving the member's pushes. */
export async function stopPush(): Promise<void> {
  const token = await storage.get<string>(TOKEN_KEY);
  if (!native()) await unsubscribeWeb().catch(() => undefined);
  if (!token) return;
  await unregisterPushToken(token).catch(() => undefined);
  await storage.remove(TOKEN_KEY);
}

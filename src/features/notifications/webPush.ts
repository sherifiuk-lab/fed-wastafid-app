import { Capacitor } from '@capacitor/core';
import { getWebPushKey } from '@/api/notifications';
import { isIos, isStandalone } from '@/features/install/installState';

/** `install`: an iPhone, where only the app on the home screen may notify. `none`: not here. */
export type PushState = 'on' | 'off' | 'blocked' | 'install' | 'none';

const supported = () =>
  'Notification' in window && 'PushManager' in window && 'serviceWorker' in navigator;

let key: string | null = null;
async function siteKey(): Promise<string | null> {
  key ??= await getWebPushKey().catch(() => null);
  return key;
}

/** The service worker, or null when it is not there (a private window, still installing…). */
function worker(): Promise<ServiceWorkerRegistration | null> {
  return Promise.race([
    navigator.serviceWorker.ready,
    new Promise<null>((done) => {
      window.setTimeout(() => {
        done(null);
      }, 10_000);
    }),
  ]);
}

function bytes(base64Url: string): Uint8Array<ArrayBuffer> {
  const raw = atob(base64Url.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

const same = (a: ArrayBuffer | null, b: Uint8Array) => {
  if (!a) return false;
  const x = new Uint8Array(a);
  return x.length === b.length && x.every((v, i) => v === b[i]);
};

export async function webPushState(): Promise<PushState> {
  if (Capacitor.isNativePlatform()) return 'none';
  const install = isIos() && !isStandalone();
  if (!install && !supported()) return 'none';
  if (!(await siteKey())) return 'none';
  if (install) return 'install';
  if (Notification.permission === 'denied') return 'blocked';
  return Notification.permission === 'granted' ? 'on' : 'off';
}

/** Asks the browser (from a tap) and gives this browser's address for push_tokens, or null. */
export async function subscribeWeb(): Promise<string | null> {
  if (!supported()) return null;
  if (
    Notification.permission !== 'granted' &&
    (await Notification.requestPermission()) !== 'granted'
  )
    return null;
  const publicKey = await siteKey();
  const reg = publicKey ? await worker() : null;
  if (!publicKey || !reg) return null;
  const wanted = bytes(publicKey);
  let sub = await reg.pushManager.getSubscription();
  // Made with an older key of the site: it would never receive anything.
  if (sub && !same(sub.options.applicationServerKey, wanted)) {
    await sub.unsubscribe();
    sub = null;
  }
  sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: wanted });
  const { endpoint, keys } = sub.toJSON();
  return JSON.stringify({ endpoint, keys: { p256dh: keys?.p256dh, auth: keys?.auth } });
}

export async function unsubscribeWeb(): Promise<void> {
  if (!supported()) return;
  const reg = await navigator.serviceWorker.getRegistration();
  await (await reg?.pushManager.getSubscription())?.unsubscribe();
}

/** Tapped notifications: the page that was open is told; a new one gets it in its address. */
export function listenWeb(opened: (id: string, route: string | null) => void): void {
  if ('serviceWorker' in navigator)
    navigator.serviceWorker.addEventListener('message', (e: MessageEvent) => {
      const m = e.data as { type?: string; id?: string; route?: string } | null;
      if (m?.type === 'fw-push') opened(m.id ?? '', m.route ?? null);
    });
  const url = new URL(window.location.href);
  const id = url.searchParams.get('push');
  if (id === null) return;
  url.searchParams.delete('push');
  window.history.replaceState(window.history.state, '', url);
  opened(id, null);
}

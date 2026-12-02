import { pingOnline } from '@/api/home';
import { getDeviceId } from '@/lib/device';

/** How often a device with the app open says so (the server counts devices seen in 2.5 min). */
export const ONLINE_PING_MS = 60_000;

/**
 * «أونلاين» on the home page: this device pings once a minute while the app is in front, and
 * right away when it comes back. (Realtime Presence told every connected member about every
 * join and leave, which grows with the square of the audience.) Returns a stop function.
 */
export function startOnlinePing(ping: (device: string) => Promise<void> = pingOnline): () => void {
  const send = () => {
    if (document.hidden) return;
    void ping(getDeviceId()).catch(() => undefined);
  };
  send();
  const timer = window.setInterval(send, ONLINE_PING_MS);
  document.addEventListener('visibilitychange', send);
  return () => {
    window.clearInterval(timer);
    document.removeEventListener('visibilitychange', send);
  };
}

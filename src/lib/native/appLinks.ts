import { Capacitor } from '@capacitor/core';
import { takeShare } from '@/state/shareIn';

/** Query part of a shared link (`?r=…&ad=…`), or '' for anything else. */
export function linkSearch(url: string | null | undefined): string {
  if (!url) return '';
  try {
    return new URL(url).search;
  } catch {
    return '';
  }
}

const SHARED_LIVE = /^\/l\/([0-9a-f-]{36})\/?$/i;
const SHARED_POST = /^\/p\/([0-9a-f-]{36})\/?$/i;

/**
 * Where in the app a shared link points: «/khawater/<id>» for a shared post (…/p/<id>?r=…),
 * «/live/<id>» for a shared broadcast (…/l/<id>?r=…), the route after «#» for older links, or '' for the home page.
 */
export function linkRoute(url: string | null | undefined): string {
  if (!url) return '';
  try {
    const u = new URL(url);
    const post = SHARED_POST.exec(u.pathname)?.[1];
    if (post) return `/khawater/${post}`;
    const live = SHARED_LIVE.exec(u.pathname)?.[1];
    if (live) return `/live/${live}`;
    return u.hash.startsWith('#/') ? u.hash.slice(1) : '';
  } catch {
    return '';
  }
}

/**
 * Launch parameters for this start. On the web they are in the address bar; in the native
 * app a shared link that opened it (Android App Link / iOS Universal Link) carries them.
 */
export async function launchSearch(): Promise<string> {
  const { search, pathname, hash } = window.location;
  if (takeShare(search)) {
    // The installed site, from the phone's share list: a refresh must not open it again.
    window.history.replaceState(window.history.state, '', pathname + hash);
    return '';
  }
  if (search || !Capacitor.isNativePlatform()) return search;
  const { App } = await import('@capacitor/app');
  const launch = await App.getLaunchUrl().catch(() => undefined);
  if (takeShare(linkSearch(launch?.url))) return '';
  // A shared post opens on that post.
  const route = linkRoute(launch?.url);
  if (route && ['', '/'].includes(window.location.hash.replace(/^#/, '')))
    window.location.hash = route;
  return linkSearch(launch?.url);
}

/**
 * A link opened while the native app is already running: reload with its parameters so it
 * goes through exactly the same start-up as a fresh open (ad page, referral, open tracking).
 */
export function listenForAppLinks(): void {
  if (!Capacitor.isNativePlatform()) return;
  void import('@capacitor/app').then(({ App }) => {
    void App.addListener('appUrlOpen', ({ url }) => {
      const search = linkSearch(url);
      if (takeShare(search)) return;
      const route = linkRoute(url);
      if (search && search !== window.location.search)
        window.location.href = `${window.location.pathname}${search}${route ? `#${route}` : ''}`;
      else if (route) window.location.hash = route;
    });
  });
}

/**
 * «حدّث الموقع»: forgets the site's offline copy and loads the newest version. For visitors
 * whose browser keeps showing an old version and never says there is a new one.
 */
export async function refreshSite(): Promise<void> {
  try {
    const registrations = await navigator.serviceWorker.getRegistrations();
    await Promise.all(registrations.map((r) => r.unregister()));
  } catch {
    // no service worker support: the reload below is enough
  }
  try {
    const keys = await caches.keys();
    await Promise.all(keys.map((k) => caches.delete(k)));
  } catch {
    // no Cache API
  }
  const url = new URL(window.location.href);
  url.searchParams.set('u', String(Date.now()));
  window.location.replace(url.toString());
}

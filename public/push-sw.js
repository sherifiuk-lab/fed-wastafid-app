/* global self */
/* Notifications on the site (loaded by the service worker, see vite.config.ts): shows what
   supabase/functions/push-dispatch sent, and opens its page when tapped. */
self.addEventListener('push', (event) => {
  let m = {};
  try {
    m = event.data.json();
  } catch {
    /* Shown anyway: a browser stops a site that gets a push and shows nothing. */
  }
  const badge =
    typeof m.unread === 'number' && m.unread > 0 && self.navigator.setAppBadge
      ? self.navigator.setAppBadge(m.unread).catch(() => undefined)
      : undefined;
  event.waitUntil(
    Promise.all([
      badge,
      self.registration.showNotification(m.title || 'فيد واستفيد', {
        body: m.body || '',
        icon: 'icon-192.png',
        badge: 'favicon-32.png',
        dir: 'rtl',
        lang: 'ar',
        tag: m.id || 'fw',
        data: { id: m.id || '', route: m.route || '/notifications' },
      }),
    ]),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const { id, route } = event.notification.data || {};
  const page = typeof route === 'string' && route.startsWith('/') ? route : '/notifications';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windows) => {
      const open = windows[0];
      if (open) {
        open.postMessage({ type: 'fw-push', id, route: page });
        return open.focus();
      }
      return self.clients.openWindow(
        `${self.registration.scope}?push=${encodeURIComponent(id || '')}#${page}`,
      );
    }),
  );
});

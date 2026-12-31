import { readFileSync } from 'node:fs';
import { expect, test, vi } from 'vitest';

/** Runs public/push-sw.js as the service worker does and gives its handlers. */
function load(windows: { focus: () => void; postMessage: (m: unknown) => void }[] = []) {
  const on: Record<string, (e: unknown) => void> = {};
  const show = vi.fn(() => Promise.resolve());
  const openWindow = vi.fn(() => Promise.resolve());
  const self = {
    navigator: {},
    addEventListener: (name: string, fn: (e: unknown) => void) => {
      on[name] = fn;
    },
    registration: { scope: 'https://rontab.com/', showNotification: show },
    clients: { matchAll: () => Promise.resolve(windows), openWindow },
  };
  // eslint-disable-next-line @typescript-eslint/no-implied-eval, @typescript-eslint/no-unsafe-call -- our own file
  new Function('self', readFileSync('public/push-sw.js', 'utf8'))(self);
  const fire = async (name: string, event: object) => {
    let wait: unknown;
    on[name]?.({
      ...event,
      waitUntil: (p: unknown) => {
        wait = p;
      },
    });
    await wait;
  };
  return { fire, show, openWindow };
}

test('shows what was sent, and something even if it cannot be read', async () => {
  const { fire, show } = load();
  const m = { id: 'n1', title: 'سمر ردت عليك', body: '«تمام»', route: '/khawater/1' };
  await fire('push', { data: { json: () => m } });
  expect(show).toHaveBeenLastCalledWith(
    'سمر ردت عليك',
    expect.objectContaining({ body: '«تمام»', data: { id: 'n1', route: '/khawater/1' } }),
  );
  await fire('push', { data: null });
  expect(show).toHaveBeenLastCalledWith('فيد واستفيد', expect.anything());
});

test('tapped: the open page goes there, or the site is opened there', async () => {
  const notification = { close: vi.fn(), data: { id: 'n1', route: '/khawater/1' } };
  const closed = load();
  await closed.fire('notificationclick', { notification });
  expect(closed.openWindow).toHaveBeenCalledWith('https://rontab.com/?push=n1#/khawater/1');

  const page = { focus: vi.fn(), postMessage: vi.fn() };
  const open = load([page]);
  await open.fire('notificationclick', { notification });
  expect(page.postMessage).toHaveBeenCalledWith({
    type: 'fw-push',
    id: 'n1',
    route: '/khawater/1',
  });
  expect(page.focus).toHaveBeenCalled();
  expect(open.openWindow).not.toHaveBeenCalled();
});

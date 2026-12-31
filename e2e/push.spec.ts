import { expect, test, type Page } from '@playwright/test';
import { expectAccessible, expectNoHorizontalScroll, snap } from './helpers';
import { adminSignedIn, mockAdmin } from './mockAdmin';
import { defaultState, mockApi, signedIn } from './mockApi';

const KEY = `B${'A'.repeat(86)}`;
const IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1';

/** A browser that can notify, was never asked, and says `answer`. */
async function browserThatCan(page: Page, answer: 'granted' | 'denied' = 'granted') {
  await page.addInitScript((reply) => {
    const w = window as unknown as Record<string, unknown>;
    const N = { permission: sessionStorage.getItem('test-permission') ?? 'default' };
    w.Notification = Object.assign(N, {
      requestPermission: () => {
        N.permission = reply;
        sessionStorage.setItem('test-permission', reply);
        return Promise.resolve(reply);
      },
    });
    let sub: unknown = null;
    const pushManager = {
      getSubscription: () => Promise.resolve(sub),
      subscribe: (o: { applicationServerKey: Uint8Array }) => {
        sub = {
          options: { applicationServerKey: o.applicationServerKey.buffer },
          toJSON: () => ({
            endpoint: 'https://fcm.googleapis.com/fcm/send/abc',
            keys: { p256dh: 'p', auth: 'a' },
          }),
          unsubscribe: () => {
            sub = null;
            return Promise.resolve(true);
          },
        };
        return Promise.resolve(sub);
      },
    };
    w.PushManager = () => undefined;
    const reg = { pushManager };
    Object.defineProperty(navigator, 'serviceWorker', {
      value: {
        ready: Promise.resolve(reg),
        getRegistration: () => Promise.resolve(reg),
        register: () => Promise.reject(new Error('test')),
        addEventListener: () => undefined,
        controller: null,
      },
    });
  }, answer);
}

async function comment(page: Page) {
  await page.goto('/#/khawater');
  const post = page.getByRole('article', { name: 'خاطرة هالة محمود' });
  await post.getByRole('button', { name: 'تعليق', exact: true }).click();
  const panel = post.getByRole('region', { name: 'التعليقات' });
  await panel.getByRole('textbox', { name: 'اكتب تعليق' }).fill('جميل');
  await panel.getByRole('button', { name: 'ابعت' }).click();
}

const ask = (page: Page) => page.getByRole('dialog', { name: 'نبلغك لما حد يرد عليك؟' });

test('asked after the first comment, never on opening; the switch is in the settings', async ({
  page,
}, info) => {
  test.skip(info.project.name === 'iphone-15', 'an iPhone needs the home screen first');
  const state = defaultState();
  state.webPushKey = KEY;
  await mockApi(page, state);
  await signedIn(page, state);
  await browserThatCan(page);
  await page.goto('/#/khawater');
  await page.waitForTimeout(1500);
  await expect(ask(page)).toHaveCount(0);
  await comment(page);
  await expect(ask(page)).toBeVisible();
  await expectNoHorizontalScroll(page);
  await snap(page, info, '190-push-ask', false);
  await expectAccessible(page);
  await page.getByRole('button', { name: 'أيوه، بلغني' }).click();
  await expect(page.getByText('تمام، هنبلغك ✓')).toBeVisible();
  const saved = state.calls.find((c) => c.fn === 'register_push_token')?.args;
  expect(saved).toMatchObject({ p_platform: 'web' });
  expect(JSON.parse(String(saved?.p_token))).toEqual({
    endpoint: 'https://fcm.googleapis.com/fcm/send/abc',
    keys: { p256dh: 'p', auth: 'a' },
  });

  await page.goto('/#/notifications');
  await page.getByRole('button', { name: 'إعدادات الإشعارات' }).click();
  const device = page.getByRole('switch', { name: 'الإشعارات على الموبايل ده' });
  await expect(device).toBeChecked();
  await expect(page.getByRole('switch', { name: 'رسالة اليوم' })).toBeChecked();
  await expect(page.getByText('الساعة 7:00 م', { exact: false })).toBeVisible();
  await snap(page, info, '191-push-settings', false);
  await expectAccessible(page);
  await device.click();
  await expect(device).not.toBeChecked();
  expect(state.calls.some((c) => c.fn === 'unregister_push_token')).toBe(true);
  // Off stays off when the site is opened again.
  await page.reload();
  await page.getByRole('button', { name: 'إعدادات الإشعارات' }).click();
  await expect(device).not.toBeChecked();
});

test('«بعدين» keeps it away; nothing is asked before the key is made', async ({ page }, info) => {
  test.skip(info.project.name === 'iphone-15', 'an iPhone needs the home screen first');
  const state = defaultState();
  state.webPushKey = KEY;
  await mockApi(page, state);
  await signedIn(page, state);
  await browserThatCan(page);
  await comment(page);
  await ask(page).getByRole('button', { name: 'بعدين' }).click();
  await page.reload();
  await comment(page);
  await page.waitForTimeout(2500);
  await expect(ask(page)).toHaveCount(0);

  state.webPushKey = null;
  await page.evaluate(() => {
    for (const k of Object.keys(localStorage))
      if (k.includes('fw_push_ask')) localStorage.removeItem(k);
  });
  await page.reload();
  await comment(page);
  await page.waitForTimeout(2500);
  await expect(ask(page)).toHaveCount(0);
});

test.describe('an iPhone in Safari', () => {
  test.use({ userAgent: IPHONE });
  test('is shown how to put the app on the home screen first', async ({ page }, info) => {
    const state = defaultState();
    state.webPushKey = KEY;
    await mockApi(page, state);
    await signedIn(page, state);
    await comment(page);
    await ask(page).getByRole('button', { name: 'أيوه، بلغني' }).click();
    const steps = page.getByRole('dialog', { name: 'شغّل الإشعارات على الآيفون' });
    await expect(steps.getByRole('listitem')).toHaveCount(4);
    await expectNoHorizontalScroll(page);
    await snap(page, info, '192-push-iphone', false);
    await expectAccessible(page);
    await steps.getByRole('button', { name: 'تمام، فهمت' }).click();
    await expect(steps).toHaveCount(0);
  });
});

test('the same kind in a day is one line, opened in its place', async ({ page }, info) => {
  const state = defaultState();
  const at = (i: number, over: Partial<(typeof state.notifications)[number]>) => ({
    kind: 'system',
    title: '',
    body: '',
    data: {},
    id: `99999999-0000-4000-8000-00000000000${String(i)}`,
    minutesAgo: 0,
    read: false,
    ...over,
  });
  state.notifications = [
    ...['p-1', 'p-2', 'p-3'].map((p, i) =>
      at(i, {
        kind: 'system',
        title: `متابع جديد: ${state.people.find((x) => x.id === p)?.name ?? ''}`,
        body: '',
        data: { follow: p },
      }),
    ),
    at(4, { kind: 'ad_new', title: 'إعلان جديد 📢', body: 'ملابس', data: {} }),
    at(5, { kind: 'ad_new', title: 'إعلان جديد 📢', body: 'مطعمين', data: {} }),
    at(6, { kind: 'points', title: 'كسبت +5 نقاط', body: '', data: {} }),
    at(7, { kind: 'points', title: 'كسبت +20 نقطة', body: '', data: {} }),
  ];
  await mockApi(page, state);
  await signedIn(page, state);
  await page.goto('/#/notifications');
  const follows = page.getByRole('button', { name: /وواحد كمان تابعوك/ });
  await expect(follows).toBeVisible();
  await expect(page.getByRole('button', { name: /إعلانين جداد/ })).toContainText('ملابس، مطعمين');
  await expect(page.getByRole('button', { name: /كسبت 25 نقطة/ })).toBeVisible();
  await expectNoHorizontalScroll(page);
  await snap(page, info, '193-notifications-grouped', false);
  await expectAccessible(page);
  await follows.click();
  await expect(page.getByText(/^متابع جديد: /)).toHaveCount(3);
  await expectNoHorizontalScroll(page);
});

test('admin: who can be reached, the settings, and the key for browsers', async ({
  page,
}, info) => {
  const admin = await mockAdmin(page);
  await adminSignedIn(page);
  await page.goto('/#/admin/back');
  await expect(page.getByText('إشعارات الموبايل بتوصل لكام عضو')).toBeVisible();
  await expect(page.getByText('18% (54 من 300)')).toBeVisible();
  await expectNoHorizontalScroll(page);
  await snap(page, info, '194-admin-push');
  await expectAccessible(page);

  await page.evaluate(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: (s: string) => {
          (window as unknown as { copied: string }).copied = s;
          return Promise.resolve();
        },
      },
    });
  });
  const saved = page.getByRole('button', { name: 'حفظته، شغّل' });
  await expect(saved).toBeDisabled();
  await page.getByRole('button', { name: 'اعمل المفتاح وانسخه' }).click();
  await saved.click();
  await expect(page.getByText('الإشعارات اشتغلت للمتصفح والآيفون ✓')).toBeVisible();
  const copied = await page.evaluate(() => (window as unknown as { copied: string }).copied);
  expect(copied).toMatch(/^[\w-]{87}\.[\w-]{43}$/);
  // Only the public half goes to the database.
  const sent = JSON.stringify(admin.calls.filter((c) => c.path.includes('settings')));
  expect(sent).toContain(copied.split('.')[0]);
  expect(sent).not.toContain(copied.split('.')[1]);
});

test.describe('from the phone (what is shown: src/features/notifications/pushSw.test.ts)', () => {
  test('a tapped one opens its page and is counted', async ({ page }) => {
    const state = defaultState();
    await mockApi(page, state);
    await signedIn(page, state);
    await page.goto('/?push=11111111-0000-4000-8000-000000000001#/notifications');
    await expect(page.getByRole('heading', { name: 'الإشعارات' })).toBeVisible();
    await expect
      .poll(() => state.calls.find((c) => c.fn === 'push_opened')?.args.p_id)
      .toBe('11111111-0000-4000-8000-000000000001');
    expect(page.url()).not.toContain('push=');
  });
});

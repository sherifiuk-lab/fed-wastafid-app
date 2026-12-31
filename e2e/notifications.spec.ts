import { expect, test } from '@playwright/test';
import { expectAccessible, expectNoHorizontalScroll, snap } from './helpers';
import { defaultState, mockApi, signedIn } from './mockApi';

test('unread count on the bell; opening the list marks everything read', async ({ page }, info) => {
  const state = defaultState();
  await mockApi(page, state);
  await signedIn(page, state);
  await page.goto('/');
  const tab = page.getByRole('link', { name: 'الإشعارات (2 جديد)' });
  await expect(tab).toBeVisible();

  await tab.click();
  await expect(page.getByRole('heading', { name: 'الإشعارات' })).toBeVisible();
  await expect(page.getByRole('button', { name: /🎉 مبروك! كسبت/ })).toBeVisible();
  await expect(page.getByText('جديد', { exact: true })).toHaveCount(2);
  await expect(
    page.getByText('العدد اكتمل في سحب «باقة عروض VIP شهرية»', { exact: false }),
  ).toBeVisible();
  await expect
    .poll(() => state.calls.filter((c) => c.fn === 'mark_notifications_read').length)
    .toBe(1);
  await expect(page.getByRole('link', { name: 'الإشعارات', exact: true })).toBeVisible();
  await expectNoHorizontalScroll(page);
  await snap(page, info, '50-notifications');
  await expectAccessible(page);
});

test('tapping a notification opens its screen', async ({ page }) => {
  const state = defaultState();
  await mockApi(page, state);
  await signedIn(page, state);
  await page.addInitScript(() => {
    localStorage.setItem('fw_draw_seen_bbbbbbbb-0000-4000-8000-000000000003', '1');
  });
  await page.goto('/#/notifications');
  await page.getByRole('button', { name: /🎉 مبروك! كسبت/ }).click();
  await expect(page).toHaveURL(/#\/rewards\/draw\/aaaaaaaa-0000-4000-8000-000000000003$/);
  await expect(page.getByRole('button', { name: '🎁 حمّل جايزتك' })).toBeVisible();
});

test('empty and signed-out states', async ({ page }) => {
  const state = defaultState();
  state.notifications = [];
  await mockApi(page, state);
  await signedIn(page, state);
  await page.goto('/#/notifications');
  await expect(page.getByText('لسه مفيش إشعارات', { exact: false })).toBeVisible();
  await expect(page.getByRole('link', { name: 'الإشعارات', exact: true })).toBeVisible();

  await page.evaluate(() => {
    localStorage.removeItem('CapacitorStorage.fw_session_v1');
  });
});

test('visitors are asked to sign in', async ({ page }) => {
  await mockApi(page);
  await page.goto('/#/notifications');
  await page
    .getByRole('dialog', { name: 'أهلاً بيك في فيد واستفيد' })
    .getByRole('button', { name: 'اقفل' })
    .click();
  await expect(page.getByRole('heading', { name: 'ادخل علشان تشوف إشعاراتك' })).toBeVisible();
});

test('filters, follow back from a notice, and push settings with quiet hours', async ({
  page,
}, info) => {
  const state = defaultState();
  await mockApi(page, state);
  await signedIn(page, state);
  await page.goto('/#/notifications');
  // Grouped by Cairo day (near midnight a few-minutes-old notice is already «امبارح»).
  await expect(page.getByRole('heading', { name: /^(النهارده|امبارح)$/ }).first()).toBeVisible();
  await expect(page.getByRole('heading', { name: /^(امبارح|الأسبوع ده)$/ }).first()).toBeVisible();
  // Only the follow notices.
  await page.getByRole('button', { name: '👥 متابعة' }).click();
  await expect(page.getByText('متابع جديد: سعيد حسن')).toBeVisible();
  await expect(page.getByText('🎉 مبروك! كسبت')).toHaveCount(0);
  await page.getByRole('button', { name: 'تابعه برضه سعيد حسن' }).click();
  await expect.poll(() => state.people.find((p) => p.id === 'p-1')?.following).toBe(true);
  await page.getByRole('button', { name: 'الكل', exact: true }).click();
  await snap(page, info, '51-notifications-v2');

  await page.getByRole('button', { name: 'إعدادات الإشعارات' }).click();
  const sheet = page.getByRole('dialog', { name: 'إعدادات الإشعارات' });
  await sheet.getByRole('switch', { name: 'الردود والتعليقات' }).click();
  await expect.poll(() => state.notificationPrefs.muted).toEqual(['posts']);
  await sheet.getByRole('switch', { name: 'وقت الهدوء' }).click();
  await expect.poll(() => state.notificationPrefs.quiet_on).toBe(true);
  await sheet.getByLabel('لحد الساعة').selectOption({ label: '07:00' });
  await expect.poll(() => state.notificationPrefs.quiet_to).toBe(420);
  await snap(page, info, '52-notification-settings');
  await expectAccessible(page);
});

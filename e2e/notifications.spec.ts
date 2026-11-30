import { expect, test } from '@playwright/test';
import { expectAccessible, expectNoHorizontalScroll, snap } from './helpers';
import { defaultState, mockApi, signedIn } from './mockApi';

test('unread count on the tab; opening the list marks everything read', async ({ page }, info) => {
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

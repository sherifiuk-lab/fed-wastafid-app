import { expect, test } from '@playwright/test';
import { expectAccessible } from './helpers';
import { defaultState, mockApi, signedIn } from './mockApi';

function withHomeNotice(button?: Record<string, unknown>) {
  const state = defaultState();
  state.notifications.unshift({
    id: 'home-1',
    kind: 'system',
    title: 'مسابقة الأسبوع بدأت 🎉',
    body: 'ادخل شوف الجوايز',
    data: { route: '/notifications', home: true, ...(button ? { button } : {}) },
    minutesAgo: 5,
    read: false,
  });
  return state;
}

test('an admin notice «also on Home» shows once, and closing it marks it read', async ({
  page,
}) => {
  const state = withHomeNotice();
  await mockApi(page, state);
  await signedIn(page, state);
  await page.goto('/');
  const card = page.getByRole('region', { name: 'إعلان من الإدارة' });
  await expect(card.getByRole('heading', { name: 'مسابقة الأسبوع بدأت 🎉' })).toBeVisible();
  await expectAccessible(page);
  await card.getByRole('button', { name: 'اقفل' }).click();
  await expect(card).toHaveCount(0);
  expect(state.notifications.find((n) => n.id === 'home-1')?.read).toBe(true);
  // Only that notice: the others stay unread.
  expect(state.notifications.some((n) => !n.read)).toBe(true);
  await page.reload();
  await expect(page.getByRole('article').first()).toBeVisible();
  await expect(page.getByRole('region', { name: 'إعلان من الإدارة' })).toHaveCount(0);
});

test('the card button opens its page and the card is gone', async ({ page }) => {
  const state = withHomeNotice({ action: 'coupons', label: 'شوف الكوبونات' });
  await mockApi(page, state);
  await signedIn(page, state);
  await page.goto('/');
  await page.getByRole('button', { name: 'شوف الكوبونات' }).click();
  await expect(page).toHaveURL(/#\/rewards\/coupons$/);
  expect(state.notifications.find((n) => n.id === 'home-1')?.read).toBe(true);
});

test('«جهات الاتصال» on the card goes to «شجرتك» in «إعلانات»', async ({ page }) => {
  const state = withHomeNotice({ action: 'contacts', label: 'ضيف جهات الاتصال' });
  await mockApi(page, state);
  await signedIn(page, state);
  await page.goto('/');
  await page.getByRole('button', { name: 'ضيف جهات الاتصال' }).click();
  await expect(page).toHaveURL(/#\/ads$/);
  await expect(page.locator('#tree-section')).toBeInViewport();
});

test('a plain notice stays off Home', async ({ page }) => {
  const state = defaultState();
  await mockApi(page, state);
  await signedIn(page, state);
  await page.goto('/');
  await expect(page.getByRole('article').first()).toBeVisible();
  await expect(page.getByRole('region', { name: 'إعلان من الإدارة' })).toHaveCount(0);
});

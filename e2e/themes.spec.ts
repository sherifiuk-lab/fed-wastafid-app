import { expect, test, type Page } from '@playwright/test';
import { expectAccessible, expectNoHorizontalScroll, snap } from './helpers';
import { defaultState, mockApi, signedIn } from './mockApi';

const surface = (page: Page) =>
  page.evaluate(() => getComputedStyle(document.body).backgroundColor);

test('«شكل التطبيق» in «شجرتي»: light, basic, dark, or as the phone is; remembered', async ({
  page,
}, info) => {
  const state = defaultState();
  await mockApi(page, state);
  await signedIn(page, state);
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/#/tree');
  await page.getByRole('button', { name: 'الحساب' }).click();
  const menu = page.getByRole('menu');
  const pick = (name: string) => menu.getByRole('menuitemradio', { name });
  await expect(menu.getByRole('menuitemradio')).toHaveText([/فاتح/, /أساسي/, /غامق/, /الجهاز/]);
  await expect(pick('أساسي')).toBeChecked();
  expect(await surface(page)).toBe('rgb(8, 54, 47)');
  await pick('فاتح').click();
  await expect(pick('فاتح')).toBeChecked();
  expect(await surface(page)).toBe('rgb(255, 255, 255)');
  await snap(page, info, '150-theme-menu', false);
  await expectAccessible(page);
  await pick('غامق').click();
  expect(await surface(page)).toBe('rgb(36, 37, 38)');
  await pick('الجهاز').click();
  expect(await surface(page)).toBe('rgb(255, 255, 255)');
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect.poll(() => surface(page)).toBe('rgb(36, 37, 38)');
  await page.reload();
  expect(await surface(page)).toBe('rgb(36, 37, 38)');
});

const PAGES = [
  'khawater',
  'khawater?show=radio',
  'khawater/post-1',
  'ads',
  'tree',
  'points',
  'budget',
  'budget?tab=wallet',
  'budget?tab=level',
  'rewards',
  'rewards/draw',
  'rewards/coupons',
  'rewards/leaders',
  'notifications',
  'live-activity',
];
for (const theme of ['light', 'dark'])
  for (const [i, path] of PAGES.entries())
    test(`the ${theme} look is readable on ${path}`, async ({ page }, info) => {
      const state = defaultState();
      await mockApi(page, state);
      await signedIn(page, state);
      await page.addInitScript((t) => {
        localStorage.setItem('fw_theme', t);
      }, theme);
      await page.goto(`/#/${path}`);
      await expect(page.getByRole('navigation').first()).toBeVisible();
      await page.waitForTimeout(700);
      await expectNoHorizontalScroll(page);
      await snap(page, info, `151-${theme}-${String(i)}`, false);
      await expectAccessible(page);
    });

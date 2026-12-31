import { expect, test } from '@playwright/test';
import { expectAccessible, expectNoHorizontalScroll, snap } from './helpers';
import { defaultState, mockApi, signedIn } from './mockApi';

test('«الخط وحجم الكلام» in «شجرتي»: ten typefaces and four sizes, seen at once, remembered', async ({
  page,
}, info) => {
  const state = defaultState();
  await mockApi(page, state);
  await signedIn(page, state);
  await page.goto('/#/tree');
  await page.getByRole('button', { name: 'الحساب' }).click();
  await page.getByRole('menuitem', { name: /الخط وحجم الكلام/ }).click();
  const sheet = page.getByRole('dialog', { name: 'الخط وحجم الكلام' });
  // The app's own and ten more.
  await expect(sheet.getByRole('list').getByRole('button')).toHaveCount(11);
  const sample = sheet.getByText(/^صباح الخير/);
  const look = () =>
    sample.evaluate((e) => {
      const s = getComputedStyle(e);
      return [s.fontFamily.split(',')[0]?.replaceAll('"', ''), parseFloat(s.fontSize)];
    });
  expect((await look())[1]).toBe(15);
  await sheet.getByRole('button', { name: 'القاهرة' }).click();
  await sheet.getByRole('button', { name: 'أكبر' }).click();
  expect(await look()).toEqual(['fw-cairo', 18.75]);
  await expect
    .poll(() => page.evaluate(() => document.fonts.check('16px fw-cairo', 'سلام')))
    .toBe(true);
  await page.waitForTimeout(400);
  await snap(page, info, '160-text-look', false);
  await expectAccessible(page);
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-font', 'cairo');
  await expect(page.locator('html')).toHaveAttribute('data-size', 'xl');
});

const PAGES = [
  'khawater',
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
// The widest typeface and the narrowest place: the biggest words.
for (const [i, path] of PAGES.entries())
  test(`the biggest words fit on ${path}`, async ({ page }, info) => {
    const state = defaultState();
    await mockApi(page, state);
    await signedIn(page, state);
    await page.addInitScript(() => {
      localStorage.setItem('fw_font', 'kufi');
      localStorage.setItem('fw_text_size', 'xl');
    });
    await page.goto(`/#/${path}`);
    await expect(page.getByRole('navigation').first()).toBeVisible();
    await page.waitForTimeout(700);
    await expectNoHorizontalScroll(page);
    await snap(page, info, `161-xl-${String(i)}`, false);
  });

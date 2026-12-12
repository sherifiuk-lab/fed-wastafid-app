import { expect, test, type Page } from '@playwright/test';
import { mockApi } from './mockApi';

// The notice stays away from automated browsers; these tests pretend to be a person.
async function asPerson(page: Page) {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'webdriver', { get: () => false });
  });
}

test('a current browser never sees the old-browser notice', async ({ page }) => {
  await asPerson(page);
  await mockApi(page);
  await page.goto('/');
  await page.waitForLoadState('load');
  await page.waitForTimeout(2500);
  await expect(page.locator('#fw-old-browser')).toHaveCount(0);
});

test('a browser without CSS layers is told to update, and can carry on', async ({ page }) => {
  await asPerson(page);
  await mockApi(page);
  // Pretend the engine ignores @layer: the test box keeps no width.
  await page.addInitScript(() => {
    const desc = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetWidth');
    Object.defineProperty(HTMLElement.prototype, 'offsetWidth', {
      get(this: HTMLElement) {
        if (this.id === 'fw-layer-test') return 0;
        return desc?.get?.call(this) as number;
      },
    });
  });
  await page.goto('/');
  const notice = page.locator('#fw-old-browser');
  await expect(notice).toBeVisible();
  await expect(notice).toContainText('متصفحك قديم');
  const ios = /iPhone/.test(await page.evaluate(() => navigator.userAgent));
  if (ios) {
    // No store for Safari: the notice explains how to update iOS.
    await expect(notice).toContainText('تحديث البرنامج');
    await expect(page.locator('#fw-ob-update')).toHaveCount(0);
  } else {
    await expect(page.locator('#fw-ob-update')).toHaveAttribute('href', /play\.google\.com/);
  }
  await page.locator('#fw-ob-continue').click();
  await expect(notice).toHaveCount(0);
  // Not asked again in the same visit.
  await page.reload();
  await page.waitForTimeout(500);
  await expect(notice).toHaveCount(0);
});

test('when the app code cannot run, the page says so instead of staying blank', async ({ page }) => {
  await asPerson(page);
  await mockApi(page);
  await page.route(/\/assets\/index-[^/]*\.js$/, (route) => route.abort());
  await page.goto('/');
  const notice = page.locator('#fw-old-browser');
  await expect(notice).toBeVisible({ timeout: 8000 });
  await expect(notice).toContainText('مقدرش يفتح');
  await expect(page.locator('#fw-ob-continue')).toHaveCount(0);
});

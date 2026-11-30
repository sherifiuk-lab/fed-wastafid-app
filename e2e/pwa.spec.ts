import { expect, test } from '@playwright/test';
import { expectAccessible, snap } from './helpers';
import { mockApi } from './mockApi';

test('the web app is installable and shares with the new preview image', async ({
  page,
  request,
}) => {
  await mockApi(page);
  await page.goto('/');

  const manifestHref = await page.locator('link[rel="manifest"]').getAttribute('href');
  expect(manifestHref).toBeTruthy();
  const manifest = (await (await request.get(manifestHref ?? '')).json()) as Record<
    string,
    unknown
  >;
  expect(manifest).toMatchObject({
    short_name: 'فيد واستفيد',
    dir: 'rtl',
    lang: 'ar',
    display: 'standalone',
    theme_color: '#008069',
  });
  expect(JSON.stringify(manifest.icons)).toContain('maskable');

  // WhatsApp needs absolute preview URLs (HANDOFF §2).
  await expect(page.locator('meta[property="og:image"]')).toHaveAttribute(
    'content',
    'https://fed.e2e.test/og-image-v2.jpg',
  );
  await expect(page.locator('meta[property="og:title"]')).toHaveAttribute(
    'content',
    '🎁 فيد واستفيد — هدايا وكروت شحن ببلاش',
  );
  expect((await request.get('og-image-v2.jpg')).ok()).toBe(true);
  expect((await request.get('sw.js')).ok()).toBe(true);
});

test('the header install button explains how to add the app', async ({ page }, info) => {
  await mockApi(page);
  await page.goto('/');
  const signup = page.getByRole('dialog');
  if (await signup.isVisible()) await page.keyboard.press('Escape');

  // No browser install event in the test browser: the manual steps are shown.
  await page.getByRole('button', { name: 'تثبيت التطبيق' }).click();
  const sheet = page.getByRole('dialog', { name: 'ثبّت فيد واستفيد' });
  await expect(sheet).toBeVisible();
  await expect(sheet.getByRole('listitem')).not.toHaveCount(0);
  await snap(page, info, '60-install-help', false);
  await expectAccessible(page);
  await sheet.getByRole('button', { name: 'تمام' }).click();
  await expect(sheet).toBeHidden();
});

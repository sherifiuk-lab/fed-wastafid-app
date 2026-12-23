import { expect, test } from '@playwright/test';
import { expectAccessible, snap } from './helpers';
import { defaultState, mockApi, signedIn } from './mockApi';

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
    'https://fed.e2e.test/og-image-v3.jpg',
  );
  await expect(page.locator('meta[property="og:title"]')).toHaveAttribute(
    'content',
    '🎁 فيد واستفيد — هدايا مجانية وخصومات يوميًا',
  );
  expect((await request.get('og-image-v3.jpg')).ok()).toBe(true);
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

test('Android phones can download the Android app from the site', async ({ page }, info) => {
  test.skip(info.project.name === 'iphone-15', 'Android only');
  await mockApi(page);
  await page.route('https://fed.e2e.test/api/app/latest', (route) =>
    route.fulfill({
      json: {
        available: true,
        versionCode: 3,
        versionName: '1.0.2',
        notes: '',
        bytes: 4_404_019,
        url: 'https://rontab.com/app.apk',
      },
    }),
  );
  await page.goto('/');
  const signup = page.getByRole('dialog');
  if (await signup.isVisible()) await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'تثبيت التطبيق' }).click();
  const sheet = page.getByRole('dialog', { name: 'ثبّت فيد واستفيد' });
  await expect(sheet.getByRole('link', { name: 'نزّل تطبيق أندرويد (4.2 ميجا)' })).toHaveAttribute(
    'href',
    'https://rontab.com/app.apk',
  );
  await expect(sheet).toContainText('اسمح بالتثبيت من المصدر ده');
  await expectAccessible(page);
});

test('seconds after opening the site, Android phones are offered the app; «بعدين» closes it until the next opening', async ({
  page,
}, info) => {
  test.skip(info.project.name === 'iphone-15', 'Android only');
  await page.clock.install();
  await mockApi(page);
  await page.route('https://fed.e2e.test/api/app/latest', (route) =>
    route.fulfill({
      json: {
        available: true,
        versionCode: 3,
        versionName: '1.0.2',
        notes: '',
        bytes: 8_447_392,
        url: 'https://rontab.com/app.apk',
      },
    }),
  );
  await page.goto('/');
  const signup = page.getByRole('dialog');
  if (await signup.isVisible()) await page.keyboard.press('Escape');
  const prompt = page.getByRole('dialog', { name: 'نزّل تطبيق فيد واستفيد 📲' });
  await page.clock.runFor(3_000);
  await expect(prompt).toHaveCount(0);
  await page.clock.runFor(6_000);
  await expect(prompt).toBeVisible();
  await expect(prompt.getByRole('link', { name: 'نزّل تطبيق أندرويد (8.1 ميجا)' })).toHaveAttribute(
    'href',
    'https://rontab.com/app.apk',
  );
  await expectAccessible(page);
  await expect(prompt.getByRole('button', { name: 'ثبّت من الموقع' })).toBeVisible();
  await expect(prompt.getByRole('button', { name: /حدّث الموقع/ })).toBeVisible();
  await prompt.getByRole('button', { name: 'بعدين' }).click();
  await expect(prompt).toBeHidden();

  // Once an opening: a reload does not bring it back.
  await page.clock.runFor(600_000);
  await expect(prompt).toHaveCount(0);
  await page.reload();
  if (await signup.isVisible()) await page.keyboard.press('Escape');
  await page.clock.runFor(70_000);
  await expect(prompt).toHaveCount(0);

  // Opened again (a new tab has its own session): it is back.
  await page.evaluate(() => {
    sessionStorage.clear();
  });
  await page.reload();
  if (await signup.isVisible()) await page.keyboard.press('Escape');
  await page.clock.runFor(10_000);
  await expect(prompt).toBeVisible();
});

test('the site opened from the home screen is offered the Android app too', async ({
  page,
}, info) => {
  test.skip(info.project.name === 'iphone-15', 'Android only');
  await page.addInitScript(() => {
    const real = window.matchMedia.bind(window);
    window.matchMedia = (q: string) => {
      const list = real(q);
      if (q.includes('standalone')) Object.defineProperty(list, 'matches', { value: true });
      return list;
    };
  });
  const state = defaultState();
  await mockApi(page, state);
  await signedIn(page, state);
  await page.route('https://fed.e2e.test/api/app/latest', (route) =>
    route.fulfill({
      json: {
        available: true,
        versionCode: 10,
        versionName: '1.0.9',
        notes: '',
        bytes: 0,
        url: 'https://rontab.com/app.apk',
      },
    }),
  );
  await page.goto('/#/tree');
  const prompt = page.getByRole('dialog', { name: 'نزّل تطبيق فيد واستفيد 📲' });
  await expect(prompt).toBeVisible({ timeout: 12_000 });
  await expect(prompt.getByRole('link', { name: 'نزّل تطبيق أندرويد', exact: true })).toBeVisible();
  // Already on the home screen: no «ثبّت من الموقع».
  await expect(prompt.getByRole('button', { name: 'ثبّت من الموقع' })).toHaveCount(0);
  await snap(page, info, 'app-offer', false);
});

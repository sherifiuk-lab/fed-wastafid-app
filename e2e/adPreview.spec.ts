import { expect, test, type Page } from '@playwright/test';
import { defaultState, mockApi, signedIn } from './mockApi';

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

async function openForm(page: Page) {
  const state = defaultState();
  state.roles.advertiser = true;
  await mockApi(page, state);
  await signedIn(page, state);
  await page.goto('/');
  await expect(page.getByText('أهلاً منى، رصيدك')).toBeVisible();
  await page.getByRole('button', { name: '+ نشر' }).click();
  return page.getByRole('dialog', { name: 'انشر إعلان' });
}

test('the ad form shows the shape sketch and previews the picked file before publishing', async ({
  page,
}) => {
  const sheet = await openForm(page);
  await expect(sheet.getByRole('img', { name: /رسم كروكي/ })).toBeVisible();
  await sheet.getByRole('button', { name: '👁 معاينة' }).click();
  await expect(sheet.getByRole('alert')).toBeVisible();
  await sheet.getByLabel('اختار صورة أو فيديو').setInputFiles({
    name: 'offer.png',
    mimeType: 'image/png',
    buffer: PNG,
  });
  await sheet.getByLabel('العنوان').fill('خصم الشتا');
  await sheet.getByRole('button', { name: '👁 معاينة' }).click();
  const preview = page.getByRole('dialog', { name: 'معاينة الإعلان' });
  await expect(preview.getByText('خصم الشتا').first()).toBeVisible();
  await expect(preview.locator('img').first()).toBeVisible();
});

test('an upright (portrait) video is refused as soon as it is picked', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(HTMLVideoElement.prototype, 'videoWidth', { get: () => 720 });
    Object.defineProperty(HTMLVideoElement.prototype, 'videoHeight', { get: () => 1280 });
    Object.defineProperty(HTMLMediaElement.prototype, 'src', {
      set(this: HTMLMediaElement) {
        setTimeout(() => this.dispatchEvent(new Event('loadeddata')), 10);
      },
      get: () => '',
    });
    HTMLMediaElement.prototype.load = () => undefined;
  });
  const sheet = await openForm(page);
  await sheet.getByLabel('اختار صورة أو فيديو').setInputFiles({
    name: 'tall.mp4',
    mimeType: 'video/mp4',
    buffer: Buffer.from('x'),
  });
  await expect(sheet.getByRole('alert')).toContainText('طولي');
  await expect(sheet.getByRole('button', { name: /tall\.mp4/ })).toHaveCount(0);
});

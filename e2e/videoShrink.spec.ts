import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { defaultState, mockApi, signedIn } from './mockApi';

const CLIP = readFileSync(new URL('./fixtures/clip.webm', import.meta.url));

/** Top-level MP4 box types in order (ftyp, moov, mdat …), found inside the upload body. */
function boxes(buf: Buffer): string[] {
  const out: string[] = [];
  // The storage client may wrap the file in a multipart form: start at the ftyp box.
  let at = Math.max(0, buf.indexOf('ftyp', 0, 'latin1') - 4);
  while (at + 8 <= buf.length && out.length < 16) {
    const size = buf.readUInt32BE(at);
    out.push(buf.toString('latin1', at + 4, at + 8));
    if (size < 8) break;
    at += size;
  }
  return out;
}

test('a video is made lighter in the browser: an MP4 that starts with its index', async ({
  page,
}) => {
  const state = defaultState();
  state.roles.advertiser = true;
  await mockApi(page, state);
  const uploaded: Buffer[] = [];
  // Registered after mockApi, so it sees the upload first and then hands it on.
  await page.route(/\/storage\/v1\/object\/ads\/members\/[^/]+\.mp4$/, async (route) => {
    const body = route.request().postDataBuffer();
    if (body) uploaded.push(body);
    await route.fallback();
  });
  await signedIn(page, state);
  await page.goto('/#/ads');
  await page.getByRole('button', { name: '+ نشر' }).click();
  const sheet = page.getByRole('dialog', { name: 'أنشئ إعلان' });
  await sheet.getByLabel('اختار صورة أو فيديو').setInputFiles({
    name: 'offer.webm',
    mimeType: 'video/webm',
    buffer: CLIP,
  });
  await sheet.getByLabel('العنوان').fill('فيديو خفيف');
  await sheet.getByRole('button', { name: 'نشر الإعلان' }).click();
  await expect(page.getByText('اتبعت للإدارة ✓ هيوصلك إشعار لما يتنشر')).toBeVisible();

  expect(uploaded).toHaveLength(1);
  const order = boxes(uploaded[0]);
  expect(order[0]).toBe('ftyp');
  expect(order.indexOf('moov')).toBeGreaterThan(-1);
  expect(order.indexOf('moov')).toBeLessThan(order.indexOf('mdat'));
  const saved = state.calls.find((c) => c.fn === 'advertiser_save_ad_v3')?.args;
  expect(String(saved?.p_url)).toMatch(/\.mp4$/);
});

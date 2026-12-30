import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { CDN, defaultState, mockApi, signedIn } from './mockApi';

const CLIP = readFileSync(new URL('./fixtures/clip.webm', import.meta.url));
const POSTER = `${CDN}/members/poster.jpg`;

test('a video ad shows its poster until the first frame, older ads without one still play', async ({
  page,
}) => {
  const state = defaultState();
  const video = (n: number, poster?: string) => ({
    id: `5555555${String(n)}-5555-4555-8555-555555555555`,
    url: `${CDN}/clip-${String(n)}.webm`,
    link: '',
    media_type: 'video',
    title: `فيديو ${String(n)}`,
    description: '',
    expires_at: null,
    ...(poster === undefined ? {} : { poster_url: poster }),
  });
  // The first has a poster; the second is an ad from before posters (no key at all).
  state.ads = [video(1, POSTER), video(2)];
  await mockApi(page, state);
  await page.route(/clip-\d\.webm/, (route) =>
    route.fulfill({ status: 200, headers: { 'content-type': 'video/webm' }, body: CLIP }),
  );
  await signedIn(page, state);
  await page.goto('/#/ads');
  const real = (n: number) =>
    page.locator(`article:not([data-clone]) video[aria-label="فيديو ${String(n)}"]`);
  await expect(real(1)).toHaveAttribute('poster', POSTER);
  await expect(real(2)).not.toHaveAttribute('poster', /./);
  // The copy of the first ad at the end of the strip shows the poster, not a black box.
  await expect(page.locator(`article[data-clone] img[src="${POSTER}"]`)).toHaveCount(1);
});

test('publishing a video uploads a poster taken from it and saves it with the ad', async ({
  page,
}) => {
  const state = defaultState();
  state.roles.advertiser = true;
  await mockApi(page, state);
  await signedIn(page, state);
  await page.goto('/#/ads');
  await page.getByRole('button', { name: '+ نشر' }).click();
  const sheet = page.getByRole('dialog', { name: 'أنشئ إعلان' });
  await sheet.getByLabel('اختار صورة أو فيديو').setInputFiles({
    name: 'offer.webm',
    mimeType: 'video/webm',
    buffer: CLIP,
  });
  await sheet.getByLabel('العنوان').fill('فيديو العرض');
  await sheet.getByRole('button', { name: 'نشر الإعلان' }).click();
  await expect(page.getByText('اتبعت للإدارة ✓ هيوصلك إشعار لما يتنشر')).toBeVisible();

  const tickets = state.calls.filter((c) => c.fn === 'request_ad_upload').map((c) => c.args.p_ext);
  // The WebM is made lighter in the browser first, so the video goes up as MP4.
  expect(tickets).toEqual(['mp4', 'jpg']);
  expect(state.uploads).toHaveLength(2);
  const saved = state.calls.find((c) => c.fn === 'advertiser_save_ad_v3')?.args;
  expect(saved?.p_media_type).toBe('video');
  expect(String(saved?.p_poster_url)).toMatch(
    /\/storage\/v1\/object\/public\/ads\/members\/.+\.jpg$/,
  );
});

import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { CDN, defaultState, mockApi, signedIn } from './mockApi';

const CLIP = readFileSync(new URL('./fixtures/clip.webm', import.meta.url));

async function openWithVideo(page: Page, file: 'clip.webm' | 'broken.mp4') {
  const state = defaultState();
  state.ads = [
    {
      id: '33333333-3333-4333-8333-333333333333',
      url: `${CDN}/${file}`,
      link: '',
      media_type: 'video',
      title: 'فيديو العرض',
      description: 'إعلان فيديو لوحده في الشريط.',
      expires_at: null,
    },
  ];
  await mockApi(page, state);
  await page.route(`${CDN}/clip.webm`, (route) =>
    route.fulfill({ status: 200, headers: { 'content-type': 'video/webm' }, body: CLIP }),
  );
  await page.route(`${CDN}/broken.mp4`, (route) =>
    route.fulfill({ status: 200, headers: { 'content-type': 'video/mp4' }, body: 'not a video' }),
  );
  await signedIn(page, state);
  await page.goto('/');
  const video = page.locator('video');
  await expect(video).toHaveCount(1);
  return video;
}

const isPlaying = (page: Page) =>
  page.locator('video').evaluate((v: HTMLVideoElement) => !v.paused && v.currentTime > 0);

test('a video that is the only ad plays by itself', async ({ page }) => {
  await openWithVideo(page, 'clip.webm');
  await expect.poll(() => isPlaying(page), { timeout: 10_000 }).toBe(true);
  // One ad: no dots, but the pause button is there.
  await expect(page.getByRole('button', { name: /روح للإعلان/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'وقّف التقليب' }).click();
  await expect
    .poll(() => page.locator('video').evaluate((v: HTMLVideoElement) => v.paused))
    .toBe(true);
});

test('when the phone blocks autoplay, a tap on the play button starts the video', async ({
  page,
}) => {
  // Like iPhone Low Power Mode: play() is refused until the user taps.
  await page.addInitScript(() => {
    const original = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'play')?.value as (
      this: HTMLMediaElement,
    ) => Promise<void>;
    let tapped = false;
    document.addEventListener('pointerdown', () => (tapped = true), true);
    HTMLMediaElement.prototype.play = function play(this: HTMLMediaElement) {
      if (!tapped) return Promise.reject(new DOMException('blocked', 'NotAllowedError'));
      return original.call(this);
    };
  });
  await openWithVideo(page, 'clip.webm');
  const playButton = page.getByRole('button', { name: 'شغّل الفيديو' });
  await expect(playButton).toBeVisible();
  await playButton.click();
  await expect.poll(() => isPlaying(page), { timeout: 10_000 }).toBe(true);
  await expect(playButton).toBeHidden();
});

test('a video format the phone cannot play says so', async ({ page }) => {
  await openWithVideo(page, 'broken.mp4');
  await expect(page.getByText('الفيديو ده مش بيشتغل على الموبايل ده')).toBeVisible();
});

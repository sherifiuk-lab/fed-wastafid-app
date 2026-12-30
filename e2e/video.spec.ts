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
  await page.goto('/#/ads');
  const video = page.locator('video');
  await expect(video).toHaveCount(1);
  return video;
}

const isPlaying = (page: Page) =>
  page.locator('video').evaluate((v: HTMLVideoElement) => !v.paused && v.currentTime > 0);

test('a video that is the only ad plays by itself, and a tap pauses and plays it', async ({
  page,
}) => {
  await openWithVideo(page, 'clip.webm');
  await expect.poll(() => isPlaying(page), { timeout: 10_000 }).toBe(true);
  // One ad: no dots and no strip pause button (ads have fixed durations).
  await expect(page.getByRole('button', { name: /روح للإعلان|التقليب/ })).toHaveCount(0);

  // The reported bug: a tap paused it and a second tap didn't bring it back.
  await page.getByRole('button', { name: 'وقّف الفيديو' }).click();
  await expect
    .poll(() => page.locator('video').evaluate((v: HTMLVideoElement) => v.paused))
    .toBe(true);
  await page.getByRole('button', { name: 'شغّل الفيديو' }).click();
  await expect
    .poll(() => page.locator('video').evaluate((v: HTMLVideoElement) => !v.paused))
    .toBe(true);
});

test('sound turns on with the first tap, and the speaker button turns it off', async ({ page }) => {
  await openWithVideo(page, 'clip.webm');
  const muted = () => page.locator('video').evaluate((v: HTMLVideoElement) => v.muted);
  await expect.poll(() => isPlaying(page), { timeout: 10_000 }).toBe(true);
  expect(await muted()).toBe(true);
  await expect(page.getByRole('button', { name: 'شغّل الصوت' })).toBeVisible();

  // Any tap in the app counts (here: the section title).
  await page.locator('section[aria-labelledby="ads-title"]').click({ position: { x: 4, y: 4 } });
  await expect.poll(muted).toBe(false);
  await expect(page.getByRole('button', { name: 'اقفل الصوت' })).toBeVisible();

  // The member's own choice sticks.
  await page.getByRole('button', { name: 'اقفل الصوت' }).click();
  await expect.poll(muted).toBe(true);
  await page.locator('section[aria-labelledby="ads-title"]').click({ position: { x: 4, y: 4 } });
  expect(await muted()).toBe(true);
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

test('the video on screen downloads, the next one only fetches its start, the rest wait', async ({
  page,
}) => {
  const state = defaultState();
  const ad = (n: number) => ({
    id: `4444444${String(n)}-4444-4444-8444-444444444444`,
    url: `${CDN}/clip-${String(n)}.webm`,
    link: '',
    media_type: 'video',
    title: `فيديو ${String(n)}`,
    description: '',
    expires_at: null,
  });
  state.ads = [ad(1), ad(2), ad(3)];
  await mockApi(page, state);
  const fetched: string[] = [];
  await page.route(/clip-\d\.webm/, (route) => {
    fetched.push(new URL(route.request().url()).pathname);
    return route.fulfill({ status: 200, headers: { 'content-type': 'video/webm' }, body: CLIP });
  });
  await signedIn(page, state);
  await page.goto('/#/ads');
  await expect.poll(() => fetched.includes('/clip-1.webm'), { timeout: 10_000 }).toBe(true);
  const preloadOf = (n: number) =>
    page
      .locator(`article:not([data-clone]) video[aria-label="فيديو ${String(n)}"]`)
      .getAttribute('preload');
  expect(await preloadOf(1)).toBe('auto');
  expect(await preloadOf(2)).toBe('metadata');
  expect(await preloadOf(3)).toBe('none');
  // The third video isn't touched while the first one is the ad on screen.
  await page.waitForTimeout(1500);
  expect(fetched.filter((p) => p === '/clip-3.webm')).toHaveLength(0);
  await page.getByRole('button', { name: 'روح للإعلان 3' }).click();
  await expect.poll(() => fetched.includes('/clip-3.webm'), { timeout: 10_000 }).toBe(true);
});

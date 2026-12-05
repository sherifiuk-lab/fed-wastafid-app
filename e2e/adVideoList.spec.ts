import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { CDN, defaultState, mockApi, signedIn } from './mockApi';

const CLIP = readFileSync(new URL('./fixtures/clip.webm', import.meta.url));

test("an advertiser's page shows ads in one column; its video plays and counts one view", async ({
  page,
}) => {
  const state = defaultState();
  await mockApi(page, state);
  await page.route(`${CDN}/clip.webm`, (route) =>
    route.fulfill({ status: 200, headers: { 'content-type': 'video/webm' }, body: CLIP }),
  );
  await page.route('**/rest/v1/rpc/advertiser_profile_v3', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'adv-1',
        name: 'متجر النور',
        avatar: '',
        governorate: 'أسوان',
        followers: 7,
        following: false,
        ads: [
          {
            id: 'ad-v',
            url: `${CDN}/clip.webm`,
            media_type: 'video',
            title: 'فيديو المتجر',
            description: '',
            link: '',
            views: 5,
          },
          {
            id: 'ad-i',
            url: `${CDN}/ad-1.svg`,
            media_type: 'image',
            title: 'صورة المتجر',
            description: '',
            link: '',
            views: 3,
          },
        ],
        rewards: [],
        coupons: [],
      }),
    }),
  );
  await signedIn(page, state);
  await page.goto('/#/advertiser/adv-1');
  const video = page.locator('video');
  await expect(video).toHaveCount(1);
  await expect
    .poll(() => video.evaluate((v: HTMLVideoElement) => !v.paused && v.currentTime > 0), {
      timeout: 10_000,
    })
    .toBe(true);
  // One column: both cards have the same left edge.
  const boxes = await page
    .getByRole('article')
    .evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().left)));
  expect(new Set(boxes).size).toBe(1);
  // The view goes to the same counter as the home strip.
  await expect
    .poll(
      () =>
        state.calls.filter((c) => c.fn === 'record_ad_view' && c.args.p_ad_id === 'ad-v').length,
      {
        timeout: 6000,
      },
    )
    .toBe(1);
});

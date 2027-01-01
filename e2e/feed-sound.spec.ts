import { expect, test, type Page } from '@playwright/test';
import { expectAccessible, expectNoHorizontalScroll, snap } from './helpers';
import { defaultState, mockApi, quiet, signedIn } from './mockApi';

const COUNT = 9;
const reel = (n: number) => ({
  id: `v-${String(n)}`,
  author: 'p-3',
  body: `فيديو رقم ${String(n)}`,
  bg: null,
  mood: null,
  visibility: 'public' as const,
  minutesAgo: n,
  reactions: {},
  reads: [],
  comments: [],
  image: { url: `https://cdn.e2e.test/v-${String(n)}.svg`, w: 720, h: 1280 },
  reel: {
    url: `https://cdn.e2e.test/v-${String(n)}.mp4`,
    type: 'video' as const,
    poster: `https://cdn.e2e.test/v-${String(n)}.svg`,
  },
});

/** The feed with nine videos; returns the files the phone asked for. */
async function feed(page: Page): Promise<Set<string>> {
  const state = defaultState();
  state.posts.unshift(...Array.from({ length: COUNT }, (_, i) => reel(i + 1)));
  await mockApi(page, state);
  await signedIn(page, state);
  const asked = new Set<string>();
  const file = quiet();
  await page.route(/cdn\.e2e\.test\/v-\d+\.mp4/, (r) => {
    asked.add(/v-\d+/.exec(r.request().url())?.[0] ?? '');
    return r.fulfill({
      status: 206,
      body: file,
      headers: {
        'Content-Type': 'audio/wav',
        'Accept-Ranges': 'bytes',
        'Content-Range': `bytes 0-${String(file.length - 1)}/${String(file.length)}`,
      },
    });
  });
  return asked;
}
const card = (page: Page, n: number) =>
  page.getByRole('article').filter({ hasText: `فيديو رقم ${String(n)}` });
const show = (page: Page, n: number) =>
  card(page, n)
    .getByRole('button', { name: /^افتح ريلز/ })
    .evaluate((el) => {
      el.scrollIntoView({ block: 'center' });
    });
/** What is playing in the feed: «v-2 loud». */
const playing = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll<HTMLVideoElement>('article video')]
      .filter((v) => !v.paused)
      .map((v) => `${/v-\d+/.exec(v.src)?.[0] ?? ''} ${v.muted ? 'silent' : 'loud'}`)
      .join(', '),
  );
const on = { name: 'شغّل صوت الفيديوهات' };
const off = { name: 'اقفل صوت الفيديوهات' };

test('🔊 in the feed: in its place, for every video that comes, until it is turned off', async ({
  page,
}, info) => {
  // An iPhone: sound only from an element that a tap touched (play() or load() inside the tap).
  await page.addInitScript(() => {
    const allowed = new WeakSet<HTMLMediaElement>();
    const proto = HTMLMediaElement.prototype;
    // eslint-disable-next-line @typescript-eslint/unbound-method
    const { play, load } = proto;
    let tapping = false;
    for (const type of ['pointerdown', 'click'])
      window.addEventListener(
        type,
        () => {
          tapping = true;
          setTimeout(() => {
            tapping = false;
          }, 0);
        },
        true,
      );
    proto.play = function () {
      if (tapping) allowed.add(this);
      if (!this.muted && !allowed.has(this))
        return Promise.reject(new DOMException('no touch', 'NotAllowedError'));
      return play.call(this);
    };
    proto.load = function () {
      if (tapping) allowed.add(this);
      load.call(this);
    };
  });
  await feed(page);
  await page.goto('/#/khawater');
  await show(page, 1);
  await expect.poll(() => playing(page)).toBe('v-1 silent');
  await snap(page, info, '160-feed-sound-off', false);

  await card(page, 1).getByRole('button', on).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect.poll(() => playing(page)).toBe('v-1 loud');
  await expect(card(page, 1).getByRole('button', off)).toHaveAttribute('aria-pressed', 'true');
  await snap(page, info, '161-feed-sound-on', false);
  await expectAccessible(page);

  // Down past more videos than there are players, and back up: heard without another tap.
  for (const n of [2, 3, 4, 5, 6, 7, 8, 9, 8, 7]) {
    await show(page, n);
    await expect.poll(() => playing(page)).toBe(`v-${String(n)} loud`);
  }

  // Full screen from anywhere else; the feed waits behind it, and goes on after it.
  await card(page, 7)
    .getByRole('button', { name: /^افتح ريلز/ })
    .click();
  const viewer = page.getByRole('dialog', { name: 'ريلز', exact: true });
  await expect(viewer).toBeVisible();
  await expect.poll(() => playing(page)).toBe('');
  await page.keyboard.press('Escape');
  await expect(viewer).toHaveCount(0);
  await expect.poll(() => playing(page)).toBe('v-7 loud');

  // Turned off: off for the next ones, and in full screen too.
  await card(page, 7).getByRole('button', off).click();
  await expect.poll(() => playing(page)).toBe('v-7 silent');
  await show(page, 6);
  await expect.poll(() => playing(page)).toBe('v-6 silent');
  await card(page, 6)
    .getByRole('button', { name: /^افتح ريلز/ })
    .click();
  await viewer.getByRole('button', { name: 'شغّل الصوت' }).click();
  await page.keyboard.press('Escape');
  await expect.poll(() => playing(page)).toBe('v-6 loud');
  await expectNoHorizontalScroll(page);
});

test('the next four videos are fetched before they come, and no more', async ({ page }) => {
  const asked = await feed(page);
  await page.goto('/#/khawater');
  await show(page, 1);
  await expect.poll(() => [...asked].sort()).toEqual(['v-1', 'v-2', 'v-3', 'v-4', 'v-5']);
  const ready = () =>
    page.evaluate(
      () =>
        [...document.querySelectorAll<HTMLVideoElement>('article video')].filter(
          (v) => v.readyState >= 3,
        ).length,
    );
  await expect.poll(ready).toBe(5);
  await show(page, 2);
  await expect.poll(() => asked.has('v-6')).toBe(true);
  expect(asked.has('v-8')).toBe(false);
});

test('a phone that saves data fetches only the video it plays', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'connection', { value: { saveData: true } });
  });
  const asked = await feed(page);
  await page.goto('/#/khawater');
  await show(page, 1);
  await expect.poll(() => playing(page)).toBe('v-1 silent');
  await page.waitForTimeout(3500);
  expect(asked.has('v-3')).toBe(false);
});

test('the radio waits while the feed has the sound, and comes back after it', async ({ page }) => {
  // Its <audio> is not in the page: count what it was told.
  await page.addInitScript(() => {
    const w = window as unknown as { radioOn: boolean };
    w.radioOn = false;
    // eslint-disable-next-line @typescript-eslint/unbound-method
    const { play, pause } = HTMLMediaElement.prototype;
    HTMLMediaElement.prototype.play = function () {
      if (this instanceof HTMLAudioElement) w.radioOn = true;
      return play.call(this);
    };
    HTMLMediaElement.prototype.pause = function () {
      if (this instanceof HTMLAudioElement) w.radioOn = false;
      pause.call(this);
    };
  });
  const radio = () => page.evaluate(() => (window as unknown as { radioOn: boolean }).radioOn);
  await feed(page);
  await page.goto('/#/khawater');
  await expect.poll(radio).toBe(true);
  await show(page, 1);
  await card(page, 1).getByRole('button', on).click();
  await expect.poll(radio).toBe(false);
  await show(page, 3);
  await expect.poll(() => playing(page)).toBe('v-3 loud');
  // Longer than the radio's own wait between two sounds.
  await page.waitForTimeout(900);
  expect(await radio()).toBe(false);
  await card(page, 3).getByRole('button', off).click();
  await expect.poll(radio).toBe(true);
});

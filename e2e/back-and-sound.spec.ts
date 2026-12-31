import { expect, test } from '@playwright/test';
import { STATIONS } from '../src/features/khawater/radio/stations';
import { defaultState, mockApi, signedIn, type MockState } from './mockApi';

/** A minute of silence: a media element plays it, and says its length. */
function silence(): Buffer {
  const rate = 8000;
  const size = rate * 60;
  const b = Buffer.alloc(44 + size, 128);
  b.write('RIFF', 0);
  b.writeUInt32LE(36 + size, 4);
  b.write('WAVEfmt ', 8);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24);
  b.writeUInt32LE(rate, 28);
  b.writeUInt16LE(1, 32);
  b.writeUInt16LE(8, 34);
  b.write('data', 36);
  b.writeUInt32LE(size, 40);
  return b;
}

function manyPosts(): MockState {
  const state = defaultState();
  const first = state.posts[1];
  state.posts = Array.from({ length: 14 }, (_, i) => ({
    ...first,
    id: `many-${String(i)}`,
    author: i % 2 ? 'p-2' : 'p-3',
    body: `خاطرة رقم ${String(i)}`,
    minutesAgo: 10 + i,
  }));
  return state;
}

test('back from a member goes to the post it was opened from, not to the top', async ({ page }) => {
  const state = manyPosts();
  await mockApi(page, state);
  await signedIn(page, state);
  await page.goto('/#/khawater');
  const post = page.locator('[data-post="many-9"]');
  await post.scrollIntoViewIfNeeded();
  await page.waitForTimeout(250);
  const before = (await post.boundingBox())?.y ?? 0;
  const member = post.getByRole('link').nth(1);
  await member.click();
  const back = page.getByRole('button', { name: 'رجوع' });
  await expect(back).toBeVisible();
  // The member's page opens at its top.
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  // Further into one of their posts' authors' pages and scrolled there too.
  await page.evaluate(() => {
    window.scrollTo(0, 500);
  });
  await page.waitForTimeout(200);
  // A new post came meanwhile: the place is the post, not the number of pixels.
  state.posts.unshift({
    ...state.posts[0],
    id: 'many-new',
    body: 'جديدة',
    minutesAgo: 1,
  });
  await page.goBack();
  await expect(post).toBeInViewport();
  await page.waitForTimeout(500);
  expect(Math.abs(((await post.boundingBox())?.y ?? 0) - before)).toBeLessThan(4);
  // And forward again, then the page's own button.
  await member.click();
  await back.click();
  await page.waitForTimeout(500);
  expect(Math.abs(((await post.boundingBox())?.y ?? 0) - before)).toBeLessThan(4);
  // A new page still starts at its top.
  await page.getByRole('navigation').getByRole('link', { name: 'إعلانات' }).click();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
});

test('back from a member opened by a link goes to «الرئيسية»', async ({ page }) => {
  const state = defaultState();
  await mockApi(page, state);
  await signedIn(page, state);
  await page.goto('/#/u/p-2');
  await page.getByRole('button', { name: 'رجوع' }).click();
  await expect(page).toHaveURL(/#\/khawater$/);
});

test('every video «حالة» opens with its sound; the radio waits and comes back', async ({
  page,
}) => {
  const state = defaultState();
  const sara = { id: 'p-7', name: 'سارة حسن', avatar: '' };
  state.stories = [1, 2].map((n) => ({
    id: `s-v${String(n)}`,
    author: sara,
    type: 'video' as const,
    url: `https://cdn.e2e.test/story-${String(n)}.mp4`,
    caption: '',
    seen: false,
    ago: 30 - n,
  }));
  await mockApi(page, state);
  await signedIn(page, state);
  const sound = { status: 200, contentType: 'audio/wav', body: silence() };
  await page.route('https://cdn.e2e.test/**', (r) => r.fulfill(sound));
  await page.route(
    (url) => STATIONS.some((s) => s.url === url.href),
    (r) => r.fulfill(sound),
  );
  await page.goto('/#/khawater');
  const bar = page.getByRole('toolbar', { name: 'أزرار الرئيسية' });
  await expect(bar.getByRole('button', { name: 'اكتم الإذاعة' })).toBeVisible();
  await page.getByRole('button', { name: /حالات سارة حسن/ }).click();
  const viewer = page.getByRole('dialog');
  const video = viewer.locator('video');
  const heard = () => video.evaluate((v: HTMLVideoElement) => !v.paused && !v.muted);
  await expect(video).toHaveAttribute('src', /story-1/);
  await expect.poll(heard).toBe(true);
  const mute = viewer.getByRole('button', { name: 'اكتم الصوت' });
  await expect(mute).toBeVisible();
  // Quiet under the story (the page behind it has no roles while it is open).
  await expect(page.locator('[role="toolbar"] [aria-label="شغّل صوت الإذاعة"]')).toHaveCount(1);
  await viewer.getByRole('button', { name: 'الحالة اللي بعدها' }).click();
  await expect(video).toHaveAttribute('src', /story-2/);
  await expect.poll(heard).toBe(true);
  // 🔇 by hand works.
  await mute.click();
  await expect.poll(heard).toBe(false);
  await viewer.getByRole('button', { name: 'اقفل' }).click();
  await expect(bar.getByRole('button', { name: 'اكتم الإذاعة' })).toBeVisible();
});

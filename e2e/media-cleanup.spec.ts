import { expect, test } from '@playwright/test';
import { expectAccessible, expectNoHorizontalScroll, snap } from './helpers';
import { defaultState, mockApi, signedIn } from './mockApi';

const FILE = 'members/00000000-0000-4000-8000-000000000001.mp4';

test('a خاطرة about to be deleted says when, and its author can keep the file', async ({
  page,
}, info) => {
  const state = defaultState();
  const reel = { url: `https://media.rontab.com/${FILE}`, type: 'video' as const, poster: '' };
  state.posts = state.posts.slice(0, 2).map((p, i) => ({
    ...p,
    author: i === 0 ? 'me' : p.author,
    body: i === 0 ? 'فيديو العيد' : 'فيديو حد تاني',
    visibility: 'public',
    reel,
    goesInHours: 60,
  }));
  await mockApi(page, state);
  await signedIn(page, state);
  await page.route('**/api/media/file?*', (r) =>
    r.fulfill({
      body: 'x',
      headers: { 'Content-Disposition': 'attachment; filename="khatra.mp4"' },
    }),
  );
  await page.goto('/#/khawater');
  const mine = page.getByRole('article').filter({ hasText: 'فيديو العيد' });
  await expect(mine.getByText('هتتمسح بعد 3 أيام')).toBeVisible();
  const saved = page.waitForEvent('download');
  await mine.getByRole('button', { name: 'حمّلها' }).click();
  expect(new URL((await saved).url()).searchParams.get('path')).toBe(FILE);
  await expect(page.getByRole('article').filter({ hasText: 'فيديو حد تاني' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'حمّلها' })).toHaveCount(1);
  await mine.scrollIntoViewIfNeeded();
  await expectNoHorizontalScroll(page);
  await expectAccessible(page);
  await snap(page, info, 'media-goes-soon', false);
});

import { expect, test } from '@playwright/test';
import { expectAccessible, expectNoHorizontalScroll, snap } from './helpers';
import { defaultState, mockApi, quiet, signedIn, type MockPost } from './mockApi';

const base = { bg: null, mood: null, visibility: 'public' as const, reads: [] };

test('comments: newest first, and the order can be changed; «جديد» on the ones since last time', async ({
  page,
}, info) => {
  const state = defaultState();
  const comment = (n: number, more = {}): MockPost['comments'][number] => ({
    id: `c-${String(n)}`,
    parent: null,
    author: 'p-2',
    body: `تعليق رقم ${String(n)}`,
    reactions: {},
    ...more,
  });
  const post: MockPost = {
    ...base,
    id: 'many',
    author: 'p-3',
    body: 'خاطرة عليها تعليقات كتير',
    minutesAgo: 300,
    reactions: {},
    comments: [
      comment(1),
      comment(2, { reactions: { 'p-1': 'love', 'p-3': 'like', 'p-4': 'like' } }),
      comment(3),
      comment(4, { parent: 'c-3', body: 'رد أول' }),
      comment(5, { parent: 'c-3', body: 'رد تاني' }),
      comment(6),
      comment(7),
    ],
  };
  state.posts = [post];
  await mockApi(page, state);
  await signedIn(page, state);
  await page.goto('/#/khawater');
  const card = page.getByRole('article').filter({ hasText: 'خاطرة عليها تعليقات كتير' });
  await card.getByRole('button', { name: 'تعليق', exact: true }).click();
  const list = card.getByRole('region', { name: 'التعليقات' });
  const bodies = list.getByText(/^تعليق رقم/);
  await expect(bodies).toHaveText(['تعليق رقم 7', 'تعليق رقم 6', 'تعليق رقم 3']);
  await expect(list.getByText('جديد', { exact: true })).toHaveCount(0);
  await snap(page, info, '140-comments-newest', false);

  await list.getByRole('button', { name: 'ترتيب التعليقات: الأحدث' }).click();
  const sheet = page.getByRole('dialog', { name: 'ترتيب التعليقات' });
  await expect(sheet.getByRole('radio', { name: /^الأحدث/ })).toBeChecked();
  await expectAccessible(page);
  await snap(page, info, '141-comments-order', false);
  await sheet.getByRole('radio', { name: /^الأكثر تفاعل/ }).click();
  await expect(bodies.first()).toHaveText('تعليق رقم 2');
  await list.getByRole('button', { name: /^ترتيب التعليقات/ }).click();
  await sheet.getByRole('radio', { name: /^كل التعليقات/ }).click();
  await expect(bodies).toHaveText([1, 2, 3, 6, 7].map((n) => `تعليق رقم ${String(n)}`));
  await expect(list.getByText('رد تاني')).toBeVisible();

  // My own goes on top, whatever the order was.
  await list.getByRole('textbox', { name: 'اكتب تعليق' }).fill('تعليق رقم 8');
  await list.getByRole('button', { name: 'ابعت' }).click();
  await expect(bodies.first()).toHaveText('تعليق رقم 8');
  await expect(list.getByRole('button', { name: 'ترتيب التعليقات: الأحدث' })).toBeVisible();
  await expect(list.getByText('جديد', { exact: true })).toHaveCount(0);

  // Someone wrote while I was away.
  post.comments.push(comment(9));
  await page.reload();
  await card.getByRole('button', { name: 'تعليق', exact: true }).click();
  await expect(bodies.first()).toHaveText('تعليق رقم 9');
  await expect(list.getByText('جديد', { exact: true })).toHaveCount(1);
  await expectNoHorizontalScroll(page);
  await snap(page, info, '142-comments-new', false);
});

test('a reel has a player: pause, ten seconds back and on, its length and a bar to drag', async ({
  page,
}, info) => {
  const state = defaultState();
  state.posts.unshift({
    ...base,
    id: 'long',
    author: 'p-3',
    body: 'ريل طويل',
    minutesAgo: 1,
    reactions: {},
    comments: [],
    reel: { url: 'https://cdn.e2e.test/long.mp4', type: 'video', poster: '' },
  });
  await mockApi(page, state);
  await signedIn(page, state);
  // A minute of silence: a <video> plays it, and says its length.
  const file = quiet();
  await page.route('https://cdn.e2e.test/long.mp4', (r) => {
    const from = Number(/bytes=(\d+)/.exec(JSON.stringify(r.request().headers()))?.[1] ?? 0);
    return r.fulfill({
      status: 206,
      body: file.subarray(from),
      headers: {
        'Content-Type': 'audio/wav',
        'Accept-Ranges': 'bytes',
        'Content-Range': `bytes ${String(from)}-${String(file.length - 1)}/${String(file.length)}`,
      },
    });
  });
  await page.goto('/#/khawater');
  await page.getByRole('button', { name: /^افتح ريلز/ }).click();
  const viewer = page.getByRole('dialog', { name: 'ريلز', exact: true });
  await expect(viewer.getByText(/^0:0\d \/ 1:00$/)).toBeVisible();
  const at = () => viewer.locator('video').evaluate((v: HTMLVideoElement) => v.currentTime);
  const still = () => viewer.locator('video').evaluate((v: HTMLVideoElement) => v.paused);
  await expect(viewer.getByRole('button', { name: 'وقّف' })).toHaveCount(0);

  await viewer.getByRole('button', { name: 'أزرار التشغيل' }).click();
  await viewer.getByRole('button', { name: 'وقّف' }).click();
  await expect.poll(still).toBe(true);
  const before = await at();
  await viewer.getByRole('button', { name: 'قدّم 10 ثواني' }).click();
  await viewer.getByRole('button', { name: 'قدّم 10 ثواني' }).click();
  await expect.poll(at).toBeCloseTo(before + 20, 0);
  await viewer.getByRole('button', { name: 'ارجع 10 ثواني' }).click();
  await expect.poll(at).toBeCloseTo(before + 10, 0);
  await expect(viewer.getByText(/^0:1\d \/ 1:00$/)).toBeVisible();
  await expectAccessible(page);
  await snap(page, info, '143-reel-player', false);

  // The bar goes anywhere, and the end is not passed.
  await viewer.getByRole('slider', { name: 'مكانك في الفيديو' }).fill('55');
  await expect.poll(at).toBeCloseTo(55, 0);
  await viewer.getByRole('button', { name: 'قدّم 10 ثواني' }).click();
  await expect.poll(at).toBeLessThan(60);
  expect(await at()).toBeGreaterThan(59);

  // Playing again: the buttons leave by themselves.
  await viewer.getByRole('slider').fill('5');
  await viewer.getByRole('button', { name: 'شغّل' }).click();
  await expect.poll(still).toBe(false);
  await expect(viewer.getByRole('button', { name: 'وقّف' })).toHaveCount(0, { timeout: 6000 });
  await expect.poll(still).toBe(false);
});

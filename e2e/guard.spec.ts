import { expect, test } from '@playwright/test';
import { expectAccessible, expectNoHorizontalScroll, snap } from './helpers';
import { adminSignedIn, mockAdmin } from './mockAdmin';
import { defaultState, mockApi, signedIn } from './mockApi';

test('the admin edits the forbidden words and tries a sentence', async ({ page }, info) => {
  const state = await mockAdmin(page);
  await adminSignedIn(page);
  await page.goto('/#/admin/khawater');
  await page.getByRole('button', { name: '🛡️ الحماية' }).click();
  await expect(page.getByRole('switch', { name: 'امنع الكلام المسيء' })).toBeChecked();
  await expect(page.getByText('سامح فؤاد')).toBeVisible();

  await page.getByLabel('جرّب جملة').fill('يا ابن الكلب');
  await page.getByRole('button', { name: 'جرّب', exact: true }).click();
  await expect(page.getByText('مش هتعدّي بسبب «ابن الكلب»')).toBeVisible();

  await page.getByLabel('ضيف كلمات').fill('كلمة أولى\nكلمة تانية');
  await page.getByRole('button', { name: 'ضيف', exact: true }).click();
  await expect(page.getByText('اتضاف 2')).toBeVisible();
  await expect(page.getByRole('listitem').filter({ hasText: 'كلمة تانية' })).toBeVisible();
  await page.getByRole('button', { name: 'شيل «خول»' }).click();
  await expect(page.getByText('اتشالت «خول»')).toBeVisible();
  expect(state.guard.words).not.toContain('خول');
  await expectAccessible(page);
  await expectNoHorizontalScroll(page);
  await snap(page, info, '140-guard-admin');
  await page.getByRole('button', { name: 'رجّعها' }).click();
  await expect.poll(() => state.guard.words).toContain('خول');
});

test('a clip of a broadcast shows what the broadcast had reached', async ({ page }, info) => {
  const state = defaultState();
  const post = state.posts.find((p) => p.id === 'post-1');
  if (!post) throw new Error('no post');
  post.live = { viewers: 38, taps: 179_821, comments: 2, shares: 6 };
  await mockApi(page, state);
  await signedIn(page, state);
  await page.goto('/#/khawater');
  const card = page.getByRole('article', { name: 'خاطرة هالة محمود' });
  const live = card.getByRole('group', { name: 'أرقام البث' });
  await expect(live).toContainText('38 شافوه');
  await expect(live).toContainText('179.8k تفاعل');
  await live.scrollIntoViewIfNeeded();
  await expectAccessible(page);
  await expectNoHorizontalScroll(page);
  await snap(page, info, '141-live-numbers', false);
  await live.getByRole('button', { name: '2 تعليق' }).click();
  await expect(page.getByRole('dialog')).toContainText('مبروك للفايز');
  await expectAccessible(page);
  await snap(page, info, '142-live-clip-comments', false);
});

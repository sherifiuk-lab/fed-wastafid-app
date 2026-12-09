import { expect, test } from '@playwright/test';
import { expectAccessible, expectNoHorizontalScroll, snap } from './helpers';
import { adminSignedIn, mockAdmin } from './mockAdmin';
import { defaultState, mockApi, signedIn } from './mockApi';

test('«خواطر»: the feed, reactions and «قرأت»', async ({ page }, info) => {
  const state = defaultState();
  await mockApi(page, state);
  await signedIn(page, state);
  await page.goto('/');
  await page.getByRole('link', { name: 'خواطر', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'خواطر اليوم' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'إيه أحلى حاجة حصلتلك النهارده؟' })).toBeVisible();
  const post = page.getByRole('article', { name: 'خاطرة هالة محمود' });
  await expect(post.getByText('الصبح بدري وكوباية شاي')).toBeVisible();
  // «الكل» shows public posts only: my private note is under «خواطري».
  await expect(page.getByText('حاجات عايزة أعملها')).toHaveCount(0);

  await post.getByRole('button', { name: 'لايك', exact: true }).click();
  await expect(post.getByRole('button', { name: 'لايك', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect.poll(() => state.posts[0]?.likes.includes('me')).toBe(true);
  await post.getByRole('button', { name: 'قرأت', exact: true }).click();
  await expect.poll(() => state.posts[0]?.reads.includes('me')).toBe(true);
  await expectNoHorizontalScroll(page);
  await snap(page, info, '80-khawater');
  await expectAccessible(page);

  await page.getByRole('button', { name: '📝 خواطري' }).click();
  await expect(page.getByText('حاجات عايزة أعملها')).toBeVisible();
});

test('write a short post on a 🎲 colour card, tidy it and keep it for me only', async ({
  page,
}, info) => {
  const state = defaultState();
  await mockApi(page, state);
  await signedIn(page, state);
  await page.goto('/#/khawater');
  await page.getByRole('button', { name: 'بتفكر في إيه يا منى؟' }).click();
  const sheet = page.getByRole('dialog', { name: 'خاطرة جديدة' });
  await sheet.getByRole('textbox', { name: 'الخاطرة' }).fill('النهارده   حلووووو جداااا !!!!!');
  await sheet.getByRole('button', { name: '🧹 نضّفها' }).click();
  await expect(sheet.getByRole('textbox', { name: 'الخاطرة' })).toHaveValue(
    'النهارده حلووو جدااا!!',
  );
  await sheet.getByRole('button', { name: '🎲 لون عشوائي' }).click();
  await sheet.getByRole('radio', { name: '🔒 ليّا بس' }).click();
  await sheet.getByRole('button', { name: 'حاسس بإيه؟' }).click();
  await sheet.getByRole('radio', { name: '😊 مبسوط' }).click();
  await snap(page, info, '81-khawater-composer', false);
  await expectAccessible(page);
  await sheet.getByRole('button', { name: 'انشر' }).click();
  await expect.poll(() => state.posts[0]?.body).toBe('النهارده حلووو جدااا!!');
  expect(state.posts[0]?.visibility).toBe('private');
  expect(state.posts[0]?.mood).toBe('happy');
  expect(state.posts[0]?.bg).toMatch(/^#[0-9a-f]{6},#[0-9a-f]{6}$/);
});

test('answer «سؤال النهارده»', async ({ page }) => {
  const state = defaultState();
  await mockApi(page, state);
  await signedIn(page, state);
  await page.goto('/#/khawater');
  await page.getByRole('button', { name: 'جاوب ‹' }).click();
  const sheet = page.getByRole('dialog', { name: 'خاطرة جديدة' });
  await expect(sheet.getByText('إجابة على: إيه أحلى حاجة حصلتلك النهارده؟')).toBeVisible();
  await sheet.getByRole('textbox', { name: 'الخاطرة' }).fill('شفت صاحبي بعد سنين ❤️');
  await sheet.getByRole('button', { name: 'انشر' }).click();
  await expect
    .poll(() => state.calls.find((c) => c.fn === 'post_create')?.args.p_question)
    .toBe('q-1');
});

test('a post with its comments: reply, like a comment, and react', async ({ page }, info) => {
  const state = defaultState();
  await mockApi(page, state);
  await signedIn(page, state);
  await page.goto('/#/khawater/post-1');
  await expect(page.getByText('ربنا يديمها عليك 🌸')).toBeVisible();
  await expect(page.getByText('الكاتب')).toBeVisible();
  await page.getByRole('button', { name: 'رد' }).first().click();
  await expect(page.getByText('بترد على سعيد حسن')).toBeVisible();
  // iPhone zooms the page into any field under 16px (the comment bar then looks cut off).
  const sizes = await page
    .locator('input:visible, textarea:visible, select:visible')
    .evaluateAll((els) => els.map((e) => parseFloat(getComputedStyle(e).fontSize)));
  expect(Math.min(...sizes)).toBeGreaterThanOrEqual(16);
  await page.getByRole('textbox', { name: 'اكتب تعليق' }).fill('أحلى صباح 😄');
  await page.getByRole('button', { name: 'ابعت' }).click();
  await expect(page.getByText('أحلى صباح 😄')).toBeVisible();
  expect(state.posts[0]?.comments.at(-1)?.parent).toBe('c-1');
  await page.getByRole('button', { name: 'إعجاب بتعليق سعيد حسن' }).click();
  await expect.poll(() => state.posts[0]?.comments[0]?.likes.includes('me')).toBe(true);
  await page.getByRole('button', { name: 'حبيتها', exact: true }).click();
  await expect.poll(() => state.posts[0]?.loves.includes('me')).toBe(true);
  await snap(page, info, '82-khawater-post');
  await expectAccessible(page);
});

test('my post: who sees it, then delete', async ({ page }) => {
  const state = defaultState();
  await mockApi(page, state);
  await signedIn(page, state);
  await page.goto('/#/khawater');
  await page.getByRole('button', { name: '📝 خواطري' }).click();
  const mine = page.getByRole('article', { name: 'خاطرة منى علي' });
  await mine.getByRole('button', { name: 'خيارات الخاطرة' }).click();
  const menu = page.getByRole('dialog', { name: 'خاطرتك' });
  await menu.getByRole('radio', { name: /للكل/ }).click();
  await expect(menu.getByRole('radio', { name: /للكل/ })).toBeChecked();
  await expect.poll(() => state.posts.find((p) => p.id === 'post-3')?.visibility).toBe('public');
  await menu.getByRole('button', { name: '🗑️ مسح' }).click();
  await page
    .getByRole('dialog', { name: 'تمسح الخاطرة؟' })
    .getByRole('button', { name: 'مسح' })
    .click();
  await expect.poll(() => state.posts.some((p) => p.id === 'post-3')).toBe(false);
});

test('a member page shows their posts first, then their tree', async ({ page }) => {
  const state = defaultState();
  await mockApi(page, state);
  await signedIn(page, state);
  await page.goto('/#/u/p-3');
  await expect(page.getByRole('tab', { name: '📝 خواطره' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(page.getByText('الصبح بدري وكوباية شاي')).toBeVisible();
  await page.getByRole('tab', { name: '🌳 شجرته' }).click();
  await expect(page.getByRole('heading', { name: 'شجرة هالة محمود' })).toBeVisible();
});

test('admin: reported posts can be hidden', async ({ page }) => {
  await mockApi(page);
  const state = await mockAdmin(page);
  await adminSignedIn(page);
  await page.goto('/#/admin/khawater');
  await expect(page.getByText('كلام مش لطيف')).toBeVisible();
  await page.getByRole('button', { name: 'اخفيها' }).click();
  await expect
    .poll(() => state.calls.some((c) => c.path === '/rest/v1/rpc/admin_hide_post'))
    .toBe(true);
});

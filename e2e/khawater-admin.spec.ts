import { expect, test } from '@playwright/test';
import { expectAccessible, expectNoHorizontalScroll, snap } from './helpers';
import { adminSignedIn, mockAdmin } from './mockAdmin';
import { defaultState, mockApi, signedIn } from './mockApi';

test('admin on «الرئيسية»: ⋯ pins, keeps, clears reports and deletes', async ({ page }, info) => {
  const state = defaultState();
  await mockApi(page, state);
  const admin = await mockAdmin(page);
  await signedIn(page, state);
  await adminSignedIn(page);
  await page.goto('/#/khawater');
  const post = page.getByRole('article', { name: 'خاطرة هالة محمود' });
  const menu = post.getByRole('button', { name: 'خيارات الخاطرة' });
  const tools = page.getByRole('region', { name: 'أدوات الإدارة' });

  await menu.click();
  await expect(tools.getByRole('button', { name: /ثبّتها فوق الرئيسية/ })).toBeVisible();
  await snap(page, info, '96-admin-post-tools', false);
  await expectAccessible(page);
  await tools.getByRole('button', { name: /ثبّتها فوق الرئيسية/ }).click();
  await expect(page.getByText('اتثبّتت فوق الخواطر ✓')).toBeVisible();
  expect(admin.pinnedPosts).toHaveLength(1);

  await menu.click();
  await tools.getByRole('button', { name: /شيل التثبيت/ }).click();
  await expect.poll(() => admin.pinnedPosts).toEqual([]);
  await expect(tools).toBeHidden();

  await menu.click();
  await tools.getByRole('button', { name: /سيبها على طول/ }).click();
  await expect.poll(() => admin.keptPosts?.length).toBe(1);
  await expect(tools).toBeHidden();

  await menu.click();
  await expect(tools.getByRole('button', { name: /رجّعها للمسح التلقائي/ })).toBeVisible();
  await tools.getByRole('button', { name: /شيل الإبلاغات/ }).click();
  await expect(page.getByText('الإبلاغات اتشالت ✓')).toBeVisible();

  // Deleting asks first, then the post leaves the feed.
  await menu.click();
  await tools.getByRole('button', { name: /مسح$/ }).click();
  const ask = page.getByRole('dialog', { name: 'تمسح الخاطرة نهائي؟' });
  await expect(ask).toBeVisible();
  expect(admin.calls.some((c) => c.path.endsWith('/admin_delete_post'))).toBe(false);
  state.posts = state.posts.filter((p) => p.id !== 'post-1');
  await ask.getByRole('button', { name: /مسح$/ }).click();
  await expect(page.getByText('الخاطرة اتمسحت ✓')).toBeVisible();
  await expect(post).toHaveCount(0);
});

test('a member sees no admin tools in ⋯', async ({ page }) => {
  const state = defaultState();
  await mockApi(page, state);
  await signedIn(page, state);
  await page.goto('/#/khawater');
  await page
    .getByRole('article', { name: 'خاطرة هالة محمود' })
    .getByRole('button', { name: 'خيارات الخاطرة' })
    .click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.getByRole('region', { name: 'أدوات الإدارة' })).toHaveCount(0);
});

test('admin: sets how much a member may post in a day', async ({ page }, info) => {
  await mockApi(page);
  const admin = await mockAdmin(page);
  await adminSignedIn(page);
  await page.goto('/#/admin/khawater');
  await page.getByRole('button', { name: /الحدود اليومية/ }).click();
  const videos = page.getByRole('textbox', { name: /الفيديوهات في اليوم/ });
  await expect(videos).toHaveValue('15');
  await expect(page.getByText('من غير حد')).toBeVisible();
  await videos.fill('٢٠');
  await page.getByRole('textbox', { name: /المكتوبة في اليوم/ }).fill('50');
  await snap(page, info, '97-admin-post-limits', false);
  await expectNoHorizontalScroll(page);
  await expectAccessible(page);
  await page.getByRole('button', { name: 'احفظ الحدود' }).click();
  await expect
    .poll(
      () => admin.calls.find((c) => c.path === '/rest/v1/settings' && c.method === 'POST')?.body,
    )
    .toEqual([
      { key: 'khawater_max_photos', value: 30 },
      { key: 'khawater_max_videos', value: 20 },
      { key: 'khawater_max_texts', value: 50 },
    ]);
});

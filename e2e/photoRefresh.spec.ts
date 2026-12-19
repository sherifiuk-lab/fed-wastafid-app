import { expect, test } from '@playwright/test';
import { expectAccessible } from './helpers';
import { defaultState, mockApi, signedIn } from './mockApi';

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

test('«حدّث صورتك» on Home for an old blurry photo: a new upload saves both copies', async ({
  page,
}) => {
  const state = defaultState();
  state.photoIsOld = true;
  await mockApi(page, state);
  await signedIn(page, state);
  await page.goto('/');
  const card = page.getByRole('heading', { name: 'حدّث صورتك ✨' });
  await expect(card).toBeVisible();
  await expectAccessible(page);
  await page
    .getByLabel('صورة البروفايل', { exact: true })
    .first()
    .setInputFiles({ name: 'me.png', mimeType: 'image/png', buffer: PNG });
  await expect(card).toHaveCount(0);
  const call = state.calls.find((c) => c.fn === 'set_my_avatar_v3');
  expect(String(call?.args.p_url)).toMatch(/\/ads\/members\/[0-9a-f-]{36}\.(webp|jpg)$/);
});

test('«بعدين» hides the card, and a new photo never shows it', async ({ page }) => {
  const state = defaultState();
  state.photoIsOld = true;
  await mockApi(page, state);
  await signedIn(page, state);
  await page.goto('/');
  await page.getByRole('button', { name: 'بعدين' }).click();
  await expect(page.getByRole('heading', { name: 'حدّث صورتك ✨' })).toHaveCount(0);
  await page.reload();
  await expect(
    page.getByRole('heading', { name: 'جديد: ميلادي' }).or(page.locator('#ads-title')),
  ).not.toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'حدّث صورتك ✨' })).toHaveCount(0);
});

test('no card for a sharp photo', async ({ page }) => {
  const state = defaultState();
  await mockApi(page, state);
  await signedIn(page, state);
  await page.goto('/');
  await expect(page.locator('#ads-title')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'حدّث صورتك ✨' })).toHaveCount(0);
});

test('an old base64 photo moves to files by itself, once', async ({ page }) => {
  const state = defaultState();
  const old = `data:image/png;base64,${PNG.toString('base64')}`;
  state.member = { ...state.member, avatar: old };
  state.oldPhoto = { small: old, big: '' };
  await mockApi(page, state);
  await signedIn(page, state);
  await page.goto('/');
  await expect
    .poll(() => state.calls.find((c) => c.fn === 'set_my_avatar_v3')?.args.p_url)
    .toMatch(/\/ads\/members\/[0-9a-f-]{36}\.(webp|jpg)$/);
  expect(state.uploads.at(-1)).toMatch(/^members\/[0-9a-f-]{36}\.(webp|jpg)$/);
  await page.reload();
  await expect(page.getByRole('navigation', { name: 'التنقل الرئيسي' })).toBeVisible();
  expect(state.calls.filter((c) => c.fn === 'set_my_avatar_v3')).toHaveLength(1);
});

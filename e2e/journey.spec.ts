import { expect, test } from '@playwright/test';
import { adminSignedIn, mockAdmin } from './mockAdmin';
import { expectAccessible, expectNoHorizontalScroll, snap } from './helpers';
import { defaultState, mockApi, signedIn } from './mockApi';

const step = (key: string, need: number, n: number) => ({ key, need, n, done: n >= need });
const journey = (over: Record<string, unknown> = {}) => ({
  mode: 'journey',
  total: 7,
  fruits: 2,
  steps: [
    step('follow', 5, 5),
    step('post', 1, 1),
    step('comment', 3, 1),
    step('story', 1, 0),
    step('draw', 1, 0),
    step('invite', 1, 0),
  ],
  today: 'comment',
  gift_ready: false,
  gift: 300,
  days_left: 7,
  ...over,
});
const week = (tip: Record<string, unknown> | null) => ({
  mode: 'week',
  total: 7,
  fruits: 3,
  gift: 300,
  tip,
});
const line = { name: 'شجرتك النهارده' };

test('a new member: one line, opened in its place, and none once done', async ({ page }, info) => {
  const state = defaultState();
  state.day = journey();
  await mockApi(page, state);
  await signedIn(page, state);
  await page.goto('/');
  const card = page.getByRole('region', line);
  await expect(card.getByText('علّق على 3 خواطر')).toBeVisible();
  await expect(card.getByText('شجرتك بتكبر: يوم 3 من 7')).toBeVisible();
  await snap(page, info, '130-day-line', false);
  await card.getByRole('button', { name: /علّق على 3/ }).click();
  await expect(card.getByText('1 من 3')).toBeVisible();
  await expect(card.getByText(/300 نقطة/)).toBeVisible();
  await snap(page, info, '131-journey-open', false);
  await expectNoHorizontalScroll(page);
  await expectAccessible(page);
  // Done before it is seen again: nothing to say.
  state.day = journey({ today: null, fruits: 3 });
  await page.reload();
  await expect(page.getByRole('article').first()).toBeVisible();
  await expect(card).toHaveCount(0);
});

test('doing it is noticed at once', async ({ page }) => {
  const state = defaultState();
  state.day = week({ kind: 'story', done: false });
  await mockApi(page, state);
  await signedIn(page, state);
  await page.goto('/');
  const card = page.getByRole('region', line);
  await expect(card.getByText('شاركنا حالة من يومك')).toBeVisible();
  state.day = week({ kind: 'story', done: true });
  await page.locator('section button', { hasText: 'بتفكر' }).first().click();
  await page.getByRole('dialog').getByRole('textbox').first().fill('صباح الخير');
  await page
    .getByRole('dialog')
    .getByRole('button', { name: /^(انشر|نشر)/ })
    .click();
  await expect(card.getByText('تمام، مهمة النهارده خلصت')).toBeVisible();
  await expect(card).toHaveCount(0, { timeout: 6000 });
});

test('everyone: a suggestion of the day; × hides it, and it stays hidden', async ({
  page,
}, info) => {
  const state = defaultState();
  state.day = week({ kind: 'reply', done: false, id: 'post-1', name: 'سمر' });
  await mockApi(page, state);
  await signedIn(page, state);
  await page.goto('/');
  const card = page.getByRole('region', line);
  await card.getByRole('button', { name: /خاطرة سمر مستنية أول رد/ }).click();
  await snap(page, info, '132-day-line-week', false);
  await expectAccessible(page);
  await card.getByRole('button', { name: 'رد على سمر' }).click();
  await expect(page).toHaveURL(/khawater\/post-1/);
  await page.goBack();
  await card.getByRole('button', { name: 'اخفيها لحد بكرة' }).click();
  await expect(card).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('article').first()).toBeVisible();
  await expect(card).toHaveCount(0);
});

test('the gift at the end', async ({ page }, info) => {
  const state = defaultState();
  state.day = journey({
    fruits: 6,
    today: null,
    gift_ready: true,
    steps: ['follow', 'post', 'comment', 'story', 'draw', 'invite'].map((k) => step(k, 1, 1)),
  });
  await mockApi(page, state);
  await signedIn(page, state);
  await page.goto('/');
  await page.getByRole('button', { name: /هديتك جاهزة/ }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByText('+300')).toBeVisible();
  await snap(page, info, '133-journey-gift', false);
  await expectAccessible(page);
  await sheet.getByRole('button', { name: 'خد هديتك' }).click();
  await expect(page.getByText(/وصلك 300 نقطة/)).toBeVisible();
  await expect(page.getByRole('region', line)).toHaveCount(0);
});

test('admin: who came back, and the journey’s settings', async ({ page }, info) => {
  await mockApi(page);
  const admin = await mockAdmin(page);
  await adminSignedIn(page);
  await page.goto('/#/admin/back');
  await expect(page.getByText('19% (46 من 240)')).toBeVisible();
  await expect(page.getByText('10% (131 من 1,310)')).toBeVisible();
  await snap(page, info, '134-admin-back');
  await expectNoHorizontalScroll(page);
  await expectAccessible(page);
  await page.getByRole('checkbox', { name: /السطر اليومي/ }).uncheck();
  await page.getByRole('textbox', { name: 'يتابع كام شخص' }).fill('٣');
  await page.getByRole('button', { name: 'احفظ' }).click();
  const saved = () =>
    admin.calls.find((c) => c.path === '/rest/v1/settings' && c.method === 'POST')?.body as
      { key: string; value: number }[] | undefined;
  await expect.poll(saved).toContainEqual({ key: 'journey_follow', value: 3 });
  expect(saved()).toContainEqual({ key: 'daily_tip_on', value: 0 });
  expect(saved()).toContainEqual({ key: 'streak_bonus', value: 5 });
});

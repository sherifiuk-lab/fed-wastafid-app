import { expect, test, type Page } from '@playwright/test';
import { expectAccessible, expectNoHorizontalScroll, snap } from './helpers';
import { defaultState, mockApi, signedIn } from './mockApi';

const week = {
  mode: 'week',
  total: 7,
  fruits: 3,
  gift: 300,
  tip: { kind: 'story', done: false },
};
const look = (page: Page) => page.getByRole('region', { name: 'شكل التطبيق' });
const text = (page: Page) => page.getByRole('region', { name: 'الخط وحجم الكلام' });
const day = (page: Page) => page.getByRole('region', { name: 'شجرتك النهارده' });
const html = (page: Page) =>
  page.evaluate(() => {
    const { theme, font, size } = document.documentElement.dataset;
    return { theme, font, size };
  });

test('the look strip, then the typeface strip three days later: one line at a time', async ({
  page,
}, info) => {
  const state = defaultState();
  state.day = week;
  await mockApi(page, state);
  await signedIn(page, state, { looks: true });
  await page.goto('/');
  await expect(look(page)).toBeVisible();
  await expect(text(page)).toHaveCount(0);
  await expect(day(page)).toHaveCount(0);
  await expect(look(page).getByRole('button', { name: 'أساسي' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await snap(page, info, '162-look-strip', false);
  await expectAccessible(page);
  for (const [name, theme] of [
    ['فاتح', 'light'],
    ['غامق', 'dark'],
    ['أساسي', 'basic'],
  ] as const) {
    await look(page).getByRole('button', { name }).click();
    expect((await html(page)).theme).toBe(theme);
    await expectAccessible(page);
  }
  // ✕: gone for the week, and nothing takes its place today.
  await look(page).getByRole('button', { name: 'اخفي الشريط' }).click();
  await expect(look(page)).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('article').first()).toBeVisible();
  await expect(look(page)).toHaveCount(0);
  await expect(day(page)).toHaveCount(0);

  const later = (days: number) =>
    page.evaluate((n) => {
      const t = JSON.parse(localStorage.getItem('fw_look_strips') ?? '{}') as Record<
        string,
        string
      >;
      for (const k of Object.keys(t))
        t[k] = new Date(Date.parse(t[k] ?? '') - n * 86_400_000).toISOString().slice(0, 10);
      localStorage.setItem('fw_look_strips', JSON.stringify(t));
    }, days);
  await later(1);
  await page.reload();
  await expect(day(page)).toBeVisible();
  await expect(look(page)).toHaveCount(0);

  await later(2);
  await page.reload();
  await expect(text(page)).toBeVisible();
  await expect(look(page)).toHaveCount(0);
  await expect(day(page)).toHaveCount(0);
  await snap(page, info, '163-font-strip', false);
  await text(page).getByRole('button', { name: 'المراعي' }).click();
  await text(page).getByRole('button', { name: 'كبّر الكلام' }).click();
  expect(await html(page)).toEqual({ theme: 'basic', font: 'almarai', size: 'l' });
  await text(page).getByRole('button', { name: 'كبّر الكلام' }).click();
  await expect(text(page).getByRole('button', { name: 'كبّر الكلام' })).toBeDisabled();
  await expect(text(page).getByRole('button', { name: 'المراعي' })).toBeInViewport({ ratio: 1 });
  await snap(page, info, '164-font-strip-big', false);
  await expectAccessible(page);
  await expectNoHorizontalScroll(page);
  await text(page).getByRole('button', { name: 'نسخ' }).click();
  await page.reload();
  // The one in use is in sight.
  await expect(text(page).getByRole('button', { name: 'نسخ' })).toBeInViewport({ ratio: 0.9 });
});

test('a new member’s first week has the journey alone', async ({ page }) => {
  const state = defaultState();
  const step = (key: string) => ({ key, need: 1, n: 0, done: false });
  state.day = {
    mode: 'journey',
    total: 7,
    fruits: 0,
    steps: ['follow', 'post', 'comment', 'story', 'draw', 'invite'].map(step),
    today: 'post',
    gift_ready: false,
    gift: 300,
    days_left: 7,
  };
  await mockApi(page, state);
  await signedIn(page, state, { looks: true });
  await page.goto('/');
  await expect(day(page)).toBeVisible();
  await expect(look(page)).toHaveCount(0);
});

import { expect, test } from '@playwright/test';
import { defaultState, mockApi, signedIn, TOKEN } from './mockApi';

test('a session saved without a name still opens «شجرتي»', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const state = defaultState();
  await mockApi(page, state);
  // Older app versions / the old address could hand over only the phone and token.
  await page.addInitScript(
    ({ token, phone }) => {
      localStorage.setItem('CapacitorStorage.fw_session_v1', JSON.stringify({ token, phone }));
    },
    { token: TOKEN, phone: state.member.phone },
  );
  await page.goto('/#/tree');
  // The page is drawn (behind the «كمّل بياناتك» sheet, since the governorate is missing too).
  await expect(page.locator('#tree-panel')).toHaveCount(1);
  await expect(page.getByRole('dialog', { name: 'كمّل بياناتك' })).toBeVisible();
  await expect(page.getByText('الصفحة دي وقعت')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('a page that crashes shows «حاول تاني» under the tabs, not a white screen', async ({
  page,
}) => {
  const state = defaultState();
  await mockApi(page, state);
  await signedIn(page, state);
  // The «النقاط» page's code file is missing (as after an update): the page can't load.
  await page.route(/\/assets\/PointsPage-/, (route) => route.abort());
  await page.addInitScript(() => {
    sessionStorage.setItem('fw_chunk_reload_at', String(Date.now()));
  });
  await page.goto('/#/points');
  await expect(page.getByRole('alert').getByText('الصفحة دي وقعت')).toBeVisible();
  await expect(page.getByRole('button', { name: 'حاول تاني' })).toBeVisible();
  // The tabs are still there to leave the page.
  await expect(page.getByRole('link', { name: /شجرتي/ }).first()).toBeVisible();
  // And we hear about it.
  await expect.poll(() => state.clientErrors.length).toBe(1);
  expect(state.clientErrors[0]).toMatch(/dynamically imported module|Failed to fetch/i);
});

test('a page file saved wrong on the way (the site page instead of code) heals by itself', async ({
  page,
}) => {
  const state = defaultState();
  await mockApi(page, state);
  await signedIn(page, state);
  // What some members got from Cloudflare: 200 with HTML, at the file's plain address only.
  await page.route(/\/assets\/RewardsPage-[\w-]+\.js$/, (route) =>
    route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>x</title>' }),
  );
  await page.goto('/#/rewards');
  await expect(page.getByRole('heading', { name: 'قسيمة خصم 100 جنيه' })).toBeVisible();
  await expect(page.getByText('الصفحة دي وقعت')).toHaveCount(0);
  await expect.poll(() => state.clientErrors.join()).toContain('Recovered page file');
});

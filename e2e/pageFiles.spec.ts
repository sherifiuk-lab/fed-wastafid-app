import { expect, test } from '@playwright/test';
import { adminSignedIn, mockAdmin } from './mockAdmin';
import { defaultState, mockApi, signedIn } from './mockApi';

// Every page loaded on demand opens even when its file arrives wrong: some members got the home page
// instead of code from a Cloudflare location (23 Dec 2026).
const PAGES = [
  ['#/points', 'PointsPage'],
  ['#/u/p-1', 'MemberPage'],
  ['#/follow-back', 'FollowBackPage'],
  ['#/budget?tab=level', 'BudgetPage'],
  ['#/budget?tab=wallet', 'BudgetPage'],
  ['#/budget', 'BudgetPage'],
  ['#/khawater', 'KhawaterPage'],
  ['#/khawater/post-1', 'PostPage'],
  ['#/rewards', 'RewardsPage'],
  ['#/rewards/draw', 'RewardsPage'],
  ['#/rewards/coupons', 'RewardsPage'],
  ['#/rewards/leaders', 'RewardsPage'],
  ['#/advertiser/adv-1', 'AdvertiserPage'],
  ['#/admin/overview', 'AdminPage'],
] as const;

for (const [route, file] of PAGES)
  test(`${route} heals when its file arrives wrong`, async ({ page }) => {
    const state = defaultState();
    await mockApi(page, state);
    if (file === 'AdminPage') {
      await mockAdmin(page);
      await adminSignedIn(page);
    } else await signedIn(page, state);
    await page.route(new RegExp(`/assets/${file}-[\\w-]+\\.js$`), (r) =>
      r.fulfill({ contentType: 'text/html', body: '<!doctype html><title>x</title>' }),
    );
    await page.goto(`/${route}`);
    await expect.poll(() => state.clientErrors.join()).toContain('Recovered page file');
    await expect(page.locator('main')).toContainText(/\S/);
    await expect(page.getByText('الصفحة دي وقعت')).toHaveCount(0);
    await expect(page).toHaveURL((url) => url.hash === route);
  });

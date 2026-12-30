import { expect, test, type Page } from '@playwright/test';
import { expectAccessible, snap } from './helpers';
import { defaultState, mockApi, signedIn, type MockState } from './mockApi';

async function open(page: Page, url: string, setup: (s: MockState) => void = () => undefined) {
  const state = defaultState();
  setup(state);
  await mockApi(page, state);
  await signedIn(page, state);
  await page.goto(url);
  return state;
}

const myAd = (id: string, title: string, views: number, opens: number, days: number) => ({
  id,
  url: 'https://cdn.test/a.png',
  link: '',
  media_type: 'image',
  title,
  description: '',
  expires_at: null,
  status: 'published' as const,
  review_note: '',
  created_at: new Date(Date.now() - days * 86_400_000).toISOString(),
  views,
  opens,
});

test('an ad linked to a prize and a coupon shows both buttons instead of the opens counter', async ({
  page,
}, info) => {
  await open(page, '/#/ads', (s) => {
    s.ads[0] = { ...s.ads[0], reward_id: 'rw-1', coupon_id: 'cp-1' };
  });
  await expect(page.locator('#ads-title')).toBeAttached();
  const ad = page.getByRole('article', { name: 'إعلان 1 من 2' });
  // The heading is for screen readers only, and the opens counter is gone from home.
  await expect(page.getByText(/^⁦\d+⁩ إعلان$/)).toHaveCount(0);
  await expect(ad.getByText(/فتح$/)).toHaveCount(0);
  await expect(ad.getByRole('link', { name: '🎁 الجايزة' })).toHaveAttribute(
    'href',
    /#\/rewards\/draw\/rw-1$/,
  );
  await expect(ad.getByRole('link', { name: '🎟️ الكوبون' })).toHaveAttribute(
    'href',
    /#\/rewards\/coupons$/,
  );
  await snap(page, info, '30-ad-links');
  await expectAccessible(page);
});

test('an ad without links shows neither button', async ({ page }) => {
  await open(page, '/#/ads');
  const ad = page.getByRole('article', { name: 'إعلان 1 من 2' });
  await expect(ad.getByRole('button', { name: 'ابعت لشجرتك' })).toBeVisible();
  await expect(ad.getByRole('link', { name: /الجايزة|الكوبون/ })).toHaveCount(0);
});

test('«شجرتي» of an advertiser: «إعلاناتي (N)» first and active, then «شجرتي (N)»', async ({
  page,
}, info) => {
  await open(page, '/#/tree', (s) => {
    s.roles.advertiser = true;
    s.myAds = [
      myAd('a1', 'عرض قديم', 10, 9, 5),
      myAd('a2', 'عرض جديد', 99, 1, 1),
      myAd('a3', 'عرض مفتوح', 50, 30, 3),
    ];
  });
  const tabs = page.getByRole('tablist', { name: 'أقسام صفحتك' });
  const first = tabs.getByRole('tab').first();
  await expect(first).toHaveText(/^إعلاناتي/);
  await expect(first).toHaveAttribute('aria-selected', 'true');
  await expect(tabs.getByRole('tab').nth(1)).toHaveText(/^شجرتي/);

  await expect(page.getByRole('group', { name: 'ترتيب إعلاناتي' }).getByRole('button')).toHaveText([
    'الأحدث',
    'الأكتر مشاهدة',
    'الأكتر فتحًا',
  ]);
  // Newest first, then by views, then by opens.
  const titles = () =>
    page.getByRole('tabpanel').getByRole('listitem').getByRole('heading', { level: 4 });
  await expect(titles()).toHaveText(['عرض جديد', 'عرض مفتوح', 'عرض قديم']);
  await page.getByRole('button', { name: 'الأكتر مشاهدة' }).click();
  await expect(titles()).toHaveText(['عرض جديد', 'عرض مفتوح', 'عرض قديم']);
  await page.getByRole('button', { name: 'الأكتر فتحًا' }).click();
  await expect(titles()).toHaveText(['عرض مفتوح', 'عرض قديم', 'عرض جديد']);
  // Each ad shows its views and opens, and can be edited or deleted (after a confirm).
  await expect(page.getByRole('tabpanel').getByText(/30/).first()).toBeVisible();
  await page.getByRole('tabpanel').getByRole('button', { name: 'حذف' }).first().click();
  await expect(page.getByRole('dialog', { name: /تحذف/ })).toBeVisible();
  await page.keyboard.press('Escape');
  await snap(page, info, '31-my-ads-tab');
  await expectAccessible(page);

  // The tree tab holds the two numbers and the list.
  await tabs.getByRole('tab').nth(1).click();
  await expect(page.getByText('سجّلوا منك')).toBeVisible();
  await expect(page.getByText('في شجرتي')).toBeVisible();
});

test('a member who is not an advertiser keeps the plain tree page', async ({ page }) => {
  await open(page, '/#/tree');
  await expect(page.getByText('سجّلوا منك')).toBeVisible();
  await expect(page.getByRole('tablist', { name: 'أقسام صفحتك' })).toHaveCount(0);
});

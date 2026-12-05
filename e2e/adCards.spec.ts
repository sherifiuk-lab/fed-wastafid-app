import { expect, test, type Page } from '@playwright/test';
import { defaultState, mockApi, signedIn, type MockState } from './mockApi';

async function open(page: Page, path: string, setup: (s: MockState) => void = () => undefined) {
  const state = defaultState();
  setup(state);
  await mockApi(page, state);
  await signedIn(page, state);
  await page.goto(path);
  return state;
}

test('«إعلاناتي» shows each ad as a card with its buttons', async ({ page }) => {
  await open(page, '/#/tree', (s) => {
    s.roles = { advertiser: true, rewards: false, needs_approval: true };
    s.myAds = [
      {
        id: 'ad-mine',
        url: 'https://cdn.e2e.test/ad-1.svg',
        link: 'https://facebook.com/shop',
        media_type: 'image',
        title: 'عرض الشتا',
        description: 'خصم على الشواحن',
        expires_at: null,
        status: 'published',
        review_note: '',
        created_at: new Date().toISOString(),
        category_id: null,
        governorate: '',
        views: 1500,
        opens: 12,
        reward_id: 'rw-1',
        coupon_id: 'cp-1',
      },
    ];
  });
  const card = page.getByRole('article').filter({ hasText: 'عرض الشتا' });
  await expect(card.getByRole('img', { name: 'عرض الشتا' })).toBeVisible();
  await expect(card.getByRole('button', { name: '↗ شارك' })).toBeVisible();
  await expect(card.getByRole('link', { name: 'فيسبوك' })).toBeVisible();
  await expect(card.getByRole('link', { name: '🎁 الجايزة' })).toBeVisible();
  await expect(card.getByRole('link', { name: '🎟️ الكوبون' })).toBeVisible();
  await expect(card.getByRole('button', { name: 'تعديل' })).toBeVisible();
});

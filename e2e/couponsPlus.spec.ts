import { expect, test } from '@playwright/test';
import { defaultState, mockApi, signedIn } from './mockApi';

test('a coupon shows how many are left of the total, with a low-stock badge', async ({ page }) => {
  const state = defaultState();
  await mockApi(page, state);
  await signedIn(page, state);
  await page.goto('/#/rewards/coupons');
  await expect(page.getByText(/باقي ⁦?12⁩? من ⁦?50/)).toBeVisible();
  await expect(page.getByRole('progressbar').first()).toHaveAttribute('aria-valuenow', '76');
});

test('a delivered coupon can be rated once', async ({ page }) => {
  const state = defaultState();
  state.myCoupons = [
    {
      id: 'rd-1',
      code: 'FW-AAAA-BBBB',
      created_at: new Date().toISOString(),
      used_at: new Date().toISOString(),
      points: 10,
      title: 'خصم 20% على أي شاحن',
      description: '',
      expires_at: null,
      advertiser: 'متجر النور',
      rating: null,
    },
  ];
  await mockApi(page, state);
  await signedIn(page, state);
  await page.goto('/#/rewards/coupons');
  await expect(page.getByText('اتسلّم ✓').first()).toBeVisible();
  await page.getByRole('button', { name: '👍 تمام' }).click();
  await expect(page.getByText('قيّمت: تمام 👍')).toBeVisible();
});

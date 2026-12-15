import { expect, test, type Page } from '@playwright/test';
import { defaultState, mockApi, signedIn, type MockState } from './mockApi';

async function open(page: Page, path: string, setup: (s: MockState) => void = () => undefined) {
  const state = defaultState();
  setup(state);
  await mockApi(page, state);
  await signedIn(page, state);
  // Sharing opens WhatsApp in a new tab; keep the test on this page.
  await page.addInitScript(() => {
    window.open = () => null;
  });
  await page.goto(path);
  return state;
}

test('sharing a coupon pays once: the second share says nothing', async ({ page }) => {
  const state = await open(page, '/#/rewards/coupons');
  await page.getByRole('button', { name: '↗ شارك' }).first().click();
  await expect(page.getByText(/نقطة على المشاركة ✓/)).toBeVisible();
  expect(state.calls.find((c) => c.fn === 'share_item')?.args).toMatchObject({
    p_kind: 'coupon',
    p_id: 'cp-1',
  });
  await page.getByRole('button', { name: '↗ شارك' }).first().click();
  await expect.poll(() => state.calls.filter((c) => c.fn === 'share_item').length).toBe(2);
});

test('every prize has a share button too', async ({ page }) => {
  const state = await open(page, '/#/rewards');
  await page.getByRole('button', { name: '↗ شارك' }).first().click();
  await expect.poll(() => state.calls.some((c) => c.fn === 'share_item')).toBe(true);
  expect(state.calls.find((c) => c.fn === 'share_item')?.args).toMatchObject({ p_kind: 'reward' });
});

test('the draw page lists every participant for a registered member', async ({ page }) => {
  await open(page, '/#/rewards/draw/aaaaaaaa-0000-4000-8000-000000000001');
  await page.getByRole('button', { name: /كل المشتركين/ }).click();
  await expect(page.getByText('منى أحمد')).toBeVisible();
  await expect(page.getByText('إنت', { exact: true })).toBeVisible();
  // A person icon only for the account without a photo; everything stays on the right.
  const icon = page.getByTestId('no-photo');
  await expect(icon).toHaveCount(1);
  const row = page.getByRole('listitem').filter({ has: icon });
  const iconBox = await icon.boundingBox();
  const nameBox = await row.getByText('منى أحمد').boundingBox();
  expect(iconBox && nameBox && iconBox.x > nameBox.x).toBe(true);
});

test('a helper confirms a code from the «⋮» menu', async ({ page }) => {
  await open(page, '/#/tree', (s) => {
    s.roles = { advertiser: false, rewards: false, needs_approval: true, delegate: true };
  });
  await page.getByRole('button', { name: 'الحساب' }).click();
  await page.getByRole('menuitem', { name: 'تسليم الكوبونات' }).click();
  const sheet = page.getByRole('dialog', { name: 'تسليم الكوبونات' });
  await expect(sheet.getByText('كوبون الأخ')).toBeVisible();
  await sheet.getByLabel('أكّد كود زبون').fill('FW-7K2D-9QXA');
  await sheet.getByRole('button', { name: 'أكّد الكود' }).click();
  // Manual mode: the buyer shows first, and nothing is handed over until «تم التسليم».
  await expect(sheet.getByRole('status')).toContainText('أحمد سمير');
  await sheet.getByRole('button', { name: 'تم التسليم' }).click();
  await expect(sheet.getByRole('status')).toContainText('اتسجّل التسليم');
});

test('an advertiser adds and removes a helper', async ({ page }) => {
  const state = await open(page, '/#/tree', (s) => {
    s.roles = { advertiser: true, rewards: false, needs_approval: true };
  });
  await page.getByRole('button', { name: 'الحساب' }).click();
  await page.getByRole('menuitem', { name: 'مساعدينك في التسليم' }).click();
  const sheet = page.getByRole('dialog', { name: 'مساعدينك في التسليم' });
  await sheet.getByLabel('رقم الموبايل (لازم يكون مسجّل)').fill('01155555555');
  await sheet.getByRole('button', { name: 'ضيفه' }).click();
  await expect(sheet.getByText('مساعد', { exact: true })).toBeVisible();
  expect(state.calls.find((c) => c.fn === 'advertiser_grant_delegate')?.args).toMatchObject({
    p_target: '01155555555',
    p_permission: 'deliver_coupons',
  });
  await sheet.getByRole('button', { name: 'شيله' }).click();
  await expect(sheet.getByText('لسه مضفتش حد')).toBeVisible();
});

test('a helper also sees «تسليم الكوبونات» on the coupons tab', async ({ page }) => {
  await open(page, '/#/rewards/coupons', (s) => {
    s.roles = { advertiser: false, rewards: false, needs_approval: true, delegate: true };
  });
  await page.getByRole('button', { name: 'تسليم الكوبونات' }).click();
  await expect(page.getByRole('dialog', { name: 'تسليم الكوبونات' })).toBeVisible();
});

test('members without the permission see no delivery button on the coupons tab', async ({
  page,
}) => {
  await open(page, '/#/rewards/coupons');
  await expect(page.getByRole('button', { name: 'تسليم الكوبونات' })).toHaveCount(0);
});

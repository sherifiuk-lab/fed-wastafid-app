import { expect, test, type Page } from '@playwright/test';
import { expectAccessible, snap } from './helpers';
import { defaultState, mockApi, signedIn, type MockState } from './mockApi';

async function open(page: Page, path = '/', setup: (s: MockState) => void = () => undefined) {
  const state = defaultState();
  setup(state);
  await mockApi(page, state);
  await signedIn(page, state);
  await page.goto(`/#${path}`);
  return state;
}

test('the first open of the day earns a point, and day 7 a bonus; the streak shows on home', async ({
  page,
}) => {
  await open(page, '/', (s) => {
    s.checkin = { already: false, streak: 7, awarded: 6, bonus: true };
  });
  await expect(page.getByText(/7 يوم ورا بعض! بونص/)).toBeVisible();
  await expect(page.getByLabel('سلسلة 7 يوم ورا بعض')).toBeVisible();
});

test('one streak: a missed day is forgiven once a month, and «ميلادي» shows the same number', async ({
  page,
}) => {
  await open(page, '/', (s) => {
    s.checkin = { already: false, streak: 12, awarded: 1, frozen: true };
    s.birthday = { day: 14, month: 11, year: null };
    s.presence.streak = 3;
  });
  await expect(page.getByText(/حماية السلسلة حافظت عليها. سلسلتك/)).toBeVisible();
  await expect(page.getByLabel('سلسلة 12 يوم ورا بعض')).toBeVisible();
  await page.getByRole('button', { name: 'ميلادي' }).click();
  const sheet = page.getByRole('dialog', { name: 'ميلادي' });
  // The Home streak (12), not «ميلادي»'s old one (3).
  await expect(sheet).toContainText('سلسلتك 12 يوم (نفس اللي في الرئيسية)');
});

test('leaders of the month: prize, medals, my place, and by governorate', async ({
  page,
}, info) => {
  await open(page, '/rewards/leaders');
  await expect(page.getByText('🏆 جايزة الشهر: كارت شحن 100 جنيه')).toBeVisible();
  const list = page.getByRole('list').last();
  await expect(list.getByRole('listitem')).toHaveCount(3);
  await expect(list.getByRole('listitem').first()).toContainText('🥇');
  await expect(list.getByText('منى (إنت)')).toBeVisible();
  await snap(page, info, '37-leaders');
  await expectAccessible(page);
  await page.getByLabel('المحافظة').selectOption('القاهرة');
  await expect(list.getByRole('listitem')).toHaveCount(1);
  await expect(list).toContainText('بسمة');
});

test('a coupon is bought with points and shows a code and QR for the shop', async ({
  page,
}, info) => {
  const state = await open(page, '/rewards/coupons');
  await expect(page.getByText('خصم 20% على أي شاحن')).toBeVisible();
  await expect(page.getByRole('link', { name: 'متجر النور · أسوان' })).toBeVisible();
  await page.getByRole('button', { name: 'خُده بـ 10 نقطة' }).click();
  await page
    .getByRole('dialog', { name: 'خصم 20% على أي شاحن' })
    .getByRole('button', { name: 'أكّد' })
    .click();
  const code = page.getByRole('dialog', { name: 'خصم 20% على أي شاحن' });
  await expect(code.getByText('FW-7K2D-9QXA')).toBeVisible();
  await expect(code.getByRole('img', { name: 'QR للكود FW-7K2D-9QXA' })).toBeVisible();
  expect(state.calls.find((c) => c.fn === 'redeem_coupon_v2')?.args).toEqual({
    p_phone: '01012345678',
    p_coupon_id: 'cp-1',
    p_device: expect.any(String),
  });
  await snap(page, info, '38-coupon-code', false);
  await expectAccessible(page);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('heading', { name: 'كوبوناتي' })).toBeVisible();
  await expect(page.getByText('✓ معاك')).toBeVisible();
});

test('an advertiser page: follow, offers, rewards and coupons', async ({ page }, info) => {
  const state = await open(page, '/advertiser/adv-1');
  await expect(page.getByRole('heading', { name: 'متجر النور' })).toBeVisible();
  await expect(page.getByText(/7⁩? متابع/)).toBeVisible();
  await expect(page.getByText('عرض الشتا')).toBeVisible();
  await expect(page.getByText('كارت 50')).toBeVisible();
  await page.getByRole('button', { name: '+ تابِع' }).click();
  await expect(page.getByRole('button', { name: '✓ بتتابعه' })).toBeVisible();
  await expect(page.getByText(/8⁩? متابع/)).toBeVisible();
  expect(state.calls.find((c) => c.fn === 'follow_advertiser')?.args).toEqual({
    p_phone: '01012345678',
    p_id: 'adv-1',
    p_follow: true,
  });
  await snap(page, info, '39-advertiser-page');
  await expectAccessible(page);
});

test('the advertiser name under an ad opens their page', async ({ page }) => {
  await open(page, '/', (s) => {
    s.ads[0] = {
      ...s.ads[0],
      advertiser: { id: 'adv-1', name: 'متجر النور', avatar: '', governorate: 'أسوان' },
    } as MockState['ads'][number];
  });
  await page.getByRole('link', { name: 'متجر النور' }).first().click();
  await expect(page).toHaveURL(/#\/advertiser\/adv-1$/);
});

test('member rewards: points always deducted, a minimum, codes per winner, contact e-mail', async ({
  page,
}) => {
  const state = await open(page, '/tree', (s) => {
    s.roles = { advertiser: false, rewards: true, needs_approval: true };
  });
  await page.getByRole('button', { name: 'الحساب' }).click();
  await page.getByRole('menuitem', { name: '+ أنشئ جايزة' }).click();
  const form = page.getByRole('dialog', { name: 'أنشئ جايزة' });
  await expect(form.getByText(/بيخصم النقاط دايماً، وأقل حاجة 5 نقطة/)).toBeVisible();
  await expect(form.getByRole('checkbox')).toHaveCount(0);
  await form.getByLabel('اسم الجايزة').fill('كارت 100');
  await form.getByLabel('عدد الفايزين', { exact: true }).fill('3');
  const codes = form.getByLabel('أكواد الجايزة (كود لكل فايز)');
  await expect
    .poll(async () => (await codes.inputValue()).split('\n').filter(Boolean).length)
    .toBe(3);
  await form.getByLabel('النقاط المطلوبة', { exact: true }).fill('3');
  await form.getByRole('button', { name: 'ابعت الجايزة' }).click();
  await expect(form.getByRole('alert')).toHaveText('أقل عدد نقاط للاشتراك هو 5');
  await form.getByLabel('النقاط المطلوبة', { exact: true }).fill('8');
  await form.getByLabel('بريدك للتواصل (اختياري)').fill('shop@example.com');
  await form.getByRole('button', { name: 'ابعت الجايزة' }).click();
  await expect(page.getByText('اتبعتت الجايزة للإدارة ✓')).toBeVisible();
  const args = state.calls.find((c) => c.fn === 'member_submit_reward_v2')?.args;
  expect(args).toMatchObject({
    p_deduct: true,
    p_points: 8,
    p_winners: 3,
    p_email: 'shop@example.com',
  });
  expect(String(args?.p_codes).split('\n')).toHaveLength(3);
});

test('an advertiser confirms a customer coupon code at the shop', async ({ page }) => {
  await open(page, '/tree', (s) => {
    s.roles = { advertiser: true, rewards: false, needs_approval: true };
  });
  await page.getByRole('button', { name: 'الحساب' }).click();
  await page.getByRole('menuitem', { name: 'كوبوناتي (معلن)' }).click();
  const sheet = page.getByRole('dialog', { name: 'كوبوناتي (معلن)' });
  await sheet.getByLabel('أكّد كود زبون').fill('fw-7k2d-9qxa');
  await sheet.getByRole('button', { name: 'أكّد الكود' }).click();
  const card = sheet.getByRole('status');
  await expect(card).toContainText('«خصم 20% على أي شاحن»');
  await expect(card).toContainText('أحمد سمير');
  await expect(card).toContainText('01012345678');
  await sheet.getByRole('button', { name: 'تم التسليم' }).click();
  await expect(card).toContainText('اتسجّل التسليم');
});

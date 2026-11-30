import { expect, test } from '@playwright/test';
import { expectAccessible, snap } from './helpers';
import { defaultState, mockApi, signedIn } from './mockApi';

const AD = '11111111-1111-4111-8111-111111111111';
const trackCalls = (state: ReturnType<typeof defaultState>) =>
  state.calls.filter((c) => c.fn === 'track_open');

test('an ad link shows the ad, reports the open once, and signs up with the referral', async ({
  page,
}, info) => {
  const state = await mockApi(page);
  await page.goto(`/?r=gqq2xa&n=${encodeURIComponent('منى')}&ad=${AD}&v=2`);
  const landing = page.getByRole('dialog', { name: 'خصم 30% على الشحن' });
  await expect(landing).toBeVisible();
  await expect(landing.getByText('📩 وصلك من منى')).toBeVisible();
  await expect(landing.getByText('اشحن رصيدك بخصم لحد آخر الأسبوع.')).toBeVisible();
  await expect(landing.getByRole('link', { name: 'المتجر' })).toHaveAttribute(
    'href',
    'https://www.noon.com/egypt-ar/offer',
  );
  await expect.poll(() => trackCalls(state).length).toBe(1);
  expect(trackCalls(state)[0]?.args).toMatchObject({ p_ref_phone: '01012345678', p_ad_id: AD });
  expect(String(trackCalls(state)[0]?.args.p_device)).toMatch(/^[A-Za-z0-9-]{8,64}$/);
  await snap(page, info, '20-ad-landing', false);
  await expectAccessible(page);

  await landing.getByRole('button', { name: 'انضم لفيد واستفيد واكسب معانا' }).click();
  const signup = page.getByRole('dialog', { name: 'أهلاً بيك في فيد واستفيد' });
  await expect(signup.getByText('جاي من دعوة منى (01012345678)')).toBeVisible();
  await signup.getByLabel('اسمك').fill('كريم');
  await signup.getByLabel('رقم الموبايل').fill('01198765432');
  await signup.getByLabel('المحافظة').selectOption('أسوان');
  await signup.getByLabel('اختار كود سري (4 أرقام)').fill('1357');
  await signup.getByLabel('اكتب الكود تاني').fill('1357');
  await signup.getByRole('button', { name: /اعمل الحساب/ }).click();
  await expect
    .poll(() => state.calls.find((c) => c.fn === 'register_account')?.args)
    .toMatchObject({
      p_ref_phone: '01012345678',
      p_invited_by: 'منى (01012345678)',
    });

  // Same device, same link: not reported again. The open is decided before the ad page
  // shows, so once the ad is back on screen the count is final.
  await page.reload();
  await expect(page.getByRole('dialog', { name: 'خصم 30% على الشحن' })).toBeVisible();
  expect(trackCalls(state)).toHaveLength(1);
});

test('old-style links still work: ?ref= with a plain number and no ad', async ({ page }) => {
  const state = await mockApi(page);
  await page.goto('/?ref=01012345678&n=Sara');
  const signup = page.getByRole('dialog', { name: 'أهلاً بيك في فيد واستفيد' });
  await expect(signup.getByText('جاي من دعوة Sara (01012345678)')).toBeVisible();
  await expect
    .poll(() => trackCalls(state)[0]?.args)
    .toMatchObject({ p_ref_phone: '01012345678', p_ad_id: null });
});

test('an expired or unknown ad skips the landing and still counts the open', async ({ page }) => {
  const state = await mockApi(page);
  await page.goto('/?r=gqq2xa&ad=99999999-9999-4999-8999-999999999999&v=2');
  await expect(page.getByRole('dialog', { name: 'أهلاً بيك في فيد واستفيد' })).toBeVisible();
  await expect.poll(() => trackCalls(state).length).toBe(1);
});

test('an ad link without an owner shows the ad but reports nothing', async ({ page }) => {
  const state = await mockApi(page);
  await page.goto(`/?ad=${AD}`);
  const landing = page.getByRole('dialog', { name: 'خصم 30% على الشحن' });
  await expect(landing.getByText('📩 عرض وصلك من صاحبك')).toBeVisible();
  await landing.getByRole('button', { name: 'اقفل' }).click();
  await expect(page.getByRole('dialog', { name: 'أهلاً بيك في فيد واستفيد' })).toBeVisible();
  expect(trackCalls(state)).toHaveLength(0);
});

test('a member opening their own link sees "continue" and is not counted', async ({ page }) => {
  const state = defaultState();
  await mockApi(page, state);
  await signedIn(page, state);
  await page.goto(`/?r=gqq2xa&ad=${AD}&v=2`);
  const landing = page.getByRole('dialog', { name: 'خصم 30% على الشحن' });
  await landing.getByRole('button', { name: 'متابعة للتطبيق' }).click();
  await expect(landing).toBeHidden();
  await expect(page.getByText('أهلاً منى، رصيدك')).toBeVisible();
  expect(trackCalls(state)).toHaveLength(0);
});

test('?admin=1 opens the admin sign-in, not the member sign-up', async ({ page }) => {
  await mockApi(page);
  await page.goto('/?admin=1');
  await expect(page.getByRole('dialog', { name: 'دخول الإدارة' })).toBeVisible();
  await expect(page.getByRole('dialog', { name: 'أهلاً بيك في فيد واستفيد' })).toHaveCount(0);
});

test('forgot PIN uses the admin number from an old ?a= link', async ({ page }) => {
  await mockApi(page);
  const opened: string[] = [];
  await page.context().route('https://wa.me/**', (route) => {
    opened.push(route.request().url());
    return route.fulfill({ status: 200, body: 'ok' });
  });
  await page.goto('/?a=201000000000');
  const sheet = page.getByRole('dialog');
  await sheet.getByRole('tab', { name: 'دخول' }).click();
  await sheet.getByLabel('رقم الموبايل').fill('01012345678');
  await sheet.getByRole('button', { name: 'نسيت الكود السري؟' }).click();
  await expect.poll(() => opened[0] ?? '').toContain('wa.me/201000000000');
});

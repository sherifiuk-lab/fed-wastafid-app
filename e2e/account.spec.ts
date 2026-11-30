import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { defaultState, mockApi, signedIn, TOKEN } from './mockApi';

/** Full-page for plain pages; viewport-only when a sheet is open (fixed layers don't stitch). */
async function snap(page: Page, info: TestInfo, name: string, fullPage = true) {
  const path = `e2e-artifacts/${info.project.name}/${name}.png`;
  await page.screenshot({ path, fullPage });
  await info.attach(name, { path, contentType: 'image/png' });
}

async function expectAccessible(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
    .analyze();
  expect(
    results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`),
  ).toEqual([]);
}

async function expectNoHorizontalScroll(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

test('first launch asks to create an account', async ({ page }, info) => {
  await mockApi(page);
  await page.goto('/?r=gqq2xa&n=سارة&v=2');
  const sheet = page.getByRole('dialog', { name: 'أهلاً بيك في فيد واستفيد' });
  await expect(sheet).toBeVisible();
  await expect(sheet.getByText('جاي من دعوة سارة (01012345678)')).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await snap(page, info, '01-signup', false);
  await expectAccessible(page);
});

test('sign-up validates, then saves the governorate', async ({ page }) => {
  const state = await mockApi(page);
  await page.goto('/');
  const sheet = page.getByRole('dialog');
  await sheet.getByLabel('اسمك').fill('أحمد علي');
  await sheet.getByLabel('رقم الموبايل').fill('01198765432');
  await sheet.getByLabel('اختار كود سري (4 أرقام)').fill('2468');
  await sheet.getByLabel('اكتب الكود تاني').fill('2468');
  await sheet.getByRole('button', { name: /اعمل الحساب/ }).click();
  await expect(sheet.getByText('اختار محافظتك')).toBeVisible();
  await sheet.getByLabel('المحافظة').selectOption('القليوبية');
  await sheet.getByRole('button', { name: /اعمل الحساب/ }).click();
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect.poll(() => state.member.governorate).toBe('القليوبية');
  const profileCall = state.calls.find((c) => c.fn === 'update_my_profile');
  expect(profileCall?.token).toBe(TOKEN);
});

test('login shows server errors, then signs in', async ({ page }, info) => {
  await mockApi(page);
  await page.goto('/');
  const sheet = page.getByRole('dialog');
  await sheet.getByRole('tab', { name: 'دخول' }).click();
  await sheet.getByLabel('رقم الموبايل').fill('01012345678');
  await sheet.getByLabel('الكود السري').fill('0000');
  await sheet.getByRole('button', { name: 'دخول' }).click();
  await expect(sheet.getByRole('alert')).toHaveText('الكود السري غير صحيح (متبقي 4 محاولات)');
  await snap(page, info, '02-login-error', false);
  await sheet.getByLabel('الكود السري').fill('1234');
  await sheet.getByRole('button', { name: 'دخول' }).click();
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(page.getByLabel('12 نقطة')).toBeVisible();
});

test('tree page shows rank, counts and invites', async ({ page }, info) => {
  const state = defaultState();
  await mockApi(page, state);
  await signedIn(page, state);
  await page.goto('/#/tree');
  await expect(page.getByRole('heading', { name: 'منى علي' })).toBeVisible();
  await expect(page.getByText('سفير فيد واستفيد')).toBeVisible();
  await expect(page.getByText('محافظة الجيزة')).toBeVisible();
  await expect(page.getByRole('button', { name: 'ادعوه كريم عبد الرحمن السيد' })).toBeVisible();
  await expect(page.getByText('✓ سجّل')).toHaveCount(2);
  await expectNoHorizontalScroll(page);
  await snap(page, info, '03-tree');
  await expectAccessible(page);

  // Catch the WhatsApp request instead of leaving the app.
  const opened: string[] = [];
  await page.context().route('https://api.whatsapp.com/**', (route) => {
    opened.push(route.request().url());
    return route.fulfill({ status: 200, body: 'ok' });
  });
  await page.getByRole('button', { name: '+ دعوة أصدقاء' }).click();
  await expect.poll(() => opened.length).toBe(1);
  const text = new URL(opened[0] ?? '').searchParams.get('text') ?? '';
  expect(text).toContain('منى بيدعوك لـ *فيد واستفيد*');
  expect(text).toContain('https://fed.e2e.test/?r=gqq2xa&v=2');
});

test('an expired session signs out and asks to log in again', async ({ page }) => {
  const state = defaultState();
  await mockApi(page, state);
  await page.addInitScript(() => {
    localStorage.setItem(
      'CapacitorStorage.fw_session_v1',
      JSON.stringify({
        token: 'b'.repeat(64),
        name: 'منى',
        phone: '01012345678',
        points: 3,
        invitedBy: null,
        avatar: '',
        governorate: 'الجيزة',
        registeredAt: null,
      }),
    );
  });
  await page.goto('/#/tree');
  const sheet = page.getByRole('dialog', { name: 'تسجيل الدخول' });
  await expect(sheet).toBeVisible();
  await expect(sheet.getByRole('alert')).toHaveText('الجلسة خلصت، ادخل تاني برقمك والكود السري');
  await expect(sheet.getByLabel('رقم الموبايل')).toHaveValue('01012345678');
});

test('settings sheets on the narrowest phone (320px)', async ({ page }, info) => {
  test.skip(info.project.name !== 'galaxy-a-small', 'one viewport is enough');
  await page.setViewportSize({ width: 320, height: 640 });
  const state = defaultState();
  await mockApi(page, state);
  await signedIn(page, state);
  await page.goto('/#/tree');
  await expect(page.getByRole('heading', { name: 'منى علي' })).toBeVisible();
  await expectNoHorizontalScroll(page);
  await page.getByRole('button', { name: 'عدّل الاسم والمحافظة' }).click();
  await expect(page.getByRole('dialog', { name: 'بياناتك' })).toBeVisible();
  await snap(page, info, '04-edit-profile-320', false);
  await expectAccessible(page);
});

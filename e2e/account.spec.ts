import { expect, test } from '@playwright/test';
import { expectAccessible, expectNoHorizontalScroll, snap } from './helpers';
import { defaultState, mockApi, signedIn, TOKEN } from './mockApi';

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
  await expect(page.getByRole('dialog', { name: 'أهلاً بيك في فيد واستفيد' })).toBeHidden();
  // A member without a photo is held on the profile-photo gate first (the contacts ask follows).
  await expect(page.getByRole('dialog', { name: 'كمّل بياناتك' })).toBeVisible();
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
  await expect(page.getByRole('dialog', { name: 'تسجيل الدخول' })).toBeHidden();
  await expect(page.getByLabel('12 نقطة')).toBeVisible();
});

test('tree page shows rank, counts and invites', async ({ page }, info) => {
  const state = defaultState();
  await mockApi(page, state);
  await signedIn(page, state);
  await page.goto('/#/tree');
  await expect(page.getByRole('heading', { name: 'منى علي' })).toBeVisible();
  await page.getByRole('button', { name: 'الحساب' }).click();
  await expect(page.getByRole('menu').getByText('سفير فيد واستفيد')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByText('محافظة الجيزة')).toBeVisible();
  await expect(page.getByRole('button', { name: 'ادعوه كريم عبد الرحمن السيد' })).toBeVisible();
  // Registered members of the tree get a follow button instead of «✓ سجّل».
  await expect(page.getByRole('button', { name: 'تابعه برضه سعيد حسن' }).first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'متابَع ✓ هالة محمود' }).first()).toBeVisible();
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
  // Account settings live in the «⋮» menu next to the profile photo.
  await page.getByRole('button', { name: 'الحساب' }).click();
  const menu = page.getByRole('menu');
  await expect(menu.getByRole('menuitem')).toHaveText([
    /مستوى 2 · نشيط/,
    '📤 شارك بروفايلك',
    'نشاطي في البث',
    /^الخط وحجم الكلام/,
    'تعديل البروفايل',
    'غيّر الكود السري',
    'تسجيل الخروج',
    'سياسة الخصوصية',
    'الشروط وقواعد السحوبات',
    '🔄 حدّث الموقع',
    'احذف حسابي',
  ]);
  await snap(page, info, '05-account-menu-320', false);
  await expectAccessible(page);
  await menu.getByRole('menuitem', { name: 'تعديل البروفايل' }).click();
  await expect(page.getByRole('dialog', { name: 'تعديل البروفايل' })).toBeVisible();
  await snap(page, info, '04-edit-profile-320', false);
  await expectAccessible(page);
});

test('a member deletes their own account after typing the PIN (Google Play)', async ({ page }) => {
  const state = defaultState();
  await mockApi(page, state);
  await signedIn(page, state);
  await page.goto('/#/tree');
  await page.getByRole('button', { name: 'الحساب' }).click();
  // The policies open on the site.
  await expect(page.getByRole('menuitem', { name: 'سياسة الخصوصية' })).toHaveAttribute(
    'href',
    /\/privacy\/$/,
  );
  await page.getByRole('menuitem', { name: 'احذف حسابي' }).click();
  const sheet = page.getByRole('dialog', { name: 'تحذف حسابك نهائياً؟' });
  await expect(sheet).toContainText('الحذف مايترجعش');
  await sheet.getByLabel('اكتب الكود السري للتأكيد').fill('9999');
  await sheet.getByRole('button', { name: 'احذف حسابي نهائياً' }).click();
  await expect(sheet).toContainText('الكود السري غير صحيح');
  expect(state.accountDeleted).toBeFalsy();
  await sheet.getByLabel('اكتب الكود السري للتأكيد').fill(state.member.pin);
  await sheet.getByRole('button', { name: 'احذف حسابي نهائياً' }).click();
  await expect(page.getByText('اتحذف حسابك')).toBeVisible();
  expect(state.accountDeleted).toBe(true);
  await expect(page.getByRole('heading', { name: 'منى علي' })).toHaveCount(0);
});

test('privacy, terms and account deletion pages are plain pages on the site', async ({ page }) => {
  for (const [path, heading] of [
    ['/privacy/', 'سياسة الخصوصية'],
    ['/terms/', 'الشروط وقواعد السحوبات'],
    ['/delete-account/', 'حذف حسابك في «فيد واستفيد»'],
  ] as const) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
    await expect(page.getByRole('link', { name: 'sherifiuk@gmail.com' }).first()).toBeVisible();
    await expectNoHorizontalScroll(page);
  }
});

test('the sign-up button shows the welcome points the admin set', async ({ page }) => {
  await mockApi(page);
  await page.goto('/');
  const signup = page.getByRole('dialog');
  await expect(
    signup.getByRole('button', { name: /اعمل الحساب \(\u2066\+100\u2069 نقطة\)/ }),
  ).toBeVisible();
});

test('a member without a photo is held on the tree for 120 s unless a photo is added', async ({
  page,
}) => {
  const state = defaultState();
  state.member.avatar = '';
  await page.clock.install();
  await mockApi(page, state);
  await signedIn(page, state);
  await page.goto('/#/rewards');
  const gate = page.getByRole('dialog', { name: 'كمّل بياناتك' });
  await expect(gate).toBeVisible();
  await expect(page).toHaveURL(/#\/tree$/);
  await expect(gate.getByRole('button', { name: 'كمّل من غير صورة' })).toBeDisabled();
  await expect(gate).toContainText('120');
  await page.keyboard.press('Escape');
  await expect(gate).toBeVisible();
  await page.clock.runFor(121_000);
  await expect(gate.getByRole('button', { name: 'كمّل من غير صورة' })).toBeEnabled();
  await gate.getByRole('button', { name: 'كمّل من غير صورة' }).click();
  await expect(gate).toBeHidden();
});

test('adding the photo releases the gate before the time is up', async ({ page }) => {
  const state = defaultState();
  state.member.avatar = '';
  await mockApi(page, state);
  await signedIn(page, state);
  await page.goto('/');
  const gate = page.getByRole('dialog', { name: 'كمّل بياناتك' });
  await expect(gate).toBeVisible();
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
    'base64',
  );
  await gate
    .getByLabel('صورة البروفايل', { exact: true })
    .setInputFiles({ name: 'me.png', mimeType: 'image/png', buffer: png });
  await expect(gate).toBeHidden();
});

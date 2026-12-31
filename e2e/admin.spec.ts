import { expect, test, type Page } from '@playwright/test';
import { expectAccessible, expectNoHorizontalScroll, snap } from './helpers';
import {
  ADMIN,
  MFA_CODE,
  NOT_ADMIN,
  adminSignedIn,
  adminState,
  mockAdmin,
  type AdminMock,
} from './mockAdmin';
import { mockApi } from './mockApi';

async function openAdmin(page: Page, path = '/#/admin'): Promise<AdminMock> {
  await mockApi(page);
  const state = await mockAdmin(page);
  await adminSignedIn(page);
  await page.goto(path);
  return state;
}

const calls = (s: AdminMock, method: string, path: string) =>
  s.calls.filter((c) => c.method === method && c.path === path);

test('?admin=1 signs in with email, password and an authenticator code; non-admins are refused', async ({
  page,
}, info) => {
  await mockApi(page);
  const state = await mockAdmin(page);
  await page.goto('/?admin=1');
  const sheet = page.getByRole('dialog', { name: 'دخول الإدارة' });
  await sheet.getByLabel('الإيميل').fill(ADMIN.email);
  await sheet.getByLabel('الباسورد').fill('wrong');
  await sheet.getByRole('button', { name: 'دخول' }).click();
  await expect(sheet.getByRole('alert')).toHaveText('الإيميل أو الباسورد غلط');

  // Another account that already has an authenticator app: code, then refused.
  await sheet.getByLabel('الإيميل').fill(NOT_ADMIN.email);
  await sheet.getByLabel('الباسورد').fill(NOT_ADMIN.password);
  await sheet.getByRole('button', { name: 'دخول' }).click();
  await expect(
    sheet.getByText('افتح تطبيق المصادقة واكتب الكود اللي فيه (6 أرقام).'),
  ).toBeVisible();
  await sheet.getByLabel('كود التحقق').fill(MFA_CODE);
  await sheet.getByRole('button', { name: 'تأكيد' }).click();
  await expect(sheet.getByRole('alert')).toHaveText('الحساب ده ماعندوش صلاحية الإدارة');

  // The admin, first time: a QR code to add the app, a wrong code, then the right one.
  await sheet.getByLabel('الإيميل').fill(ADMIN.email);
  await sheet.getByLabel('الباسورد').fill(ADMIN.password);
  await sheet.getByRole('button', { name: 'دخول' }).click();
  await expect(sheet.getByRole('img', { name: 'كود QR لتطبيق المصادقة' })).toBeVisible();
  await expect(sheet.getByText('JBSWY3DPEHPK3PXP')).toBeVisible();
  await snap(page, info, '39-admin-mfa-enroll');
  await sheet.getByLabel('كود التحقق').fill('000000');
  await sheet.getByRole('button', { name: 'تأكيد' }).click();
  await expect(sheet.getByRole('alert')).toHaveText(
    'الكود غلط أو خلص وقته، اكتب الكود الجديد اللي في التطبيق',
  );
  await sheet.getByLabel('كود التحقق').fill(MFA_CODE);
  await sheet.getByRole('button', { name: 'تأكيد' }).click();
  await expect(page).toHaveURL(/#\/admin$/);
  expect(state.factors[ADMIN.id]?.map((f) => f.status)).toEqual(['verified']);
  await expect(page.getByRole('link', { name: 'الإدارة' })).toBeVisible();
  await expect(page.getByText('مسجلين بكود')).toBeVisible();
  await expectNoHorizontalScroll(page);
  await snap(page, info, '40-admin-overview');
  await expectAccessible(page);
});

test('online now: members with photo, name and governorate; filter; a notice to one member', async ({
  page,
}, info) => {
  const state = await openAdmin(page, '/#/admin/online');
  await expect(page.getByRole('link', { name: '🟢 أونلاين' })).toHaveAttribute(
    'aria-current',
    'page',
  );
  await expect(page.getByText('عضو مسجّل أونلاين')).toBeVisible();
  const list = page.getByRole('list');
  await expect(list.getByRole('listitem')).toHaveCount(2);
  await expect(list.getByRole('listitem').first()).toContainText('منى علي');
  await expect(list.getByRole('listitem').first()).toContainText('الجيزة');
  await expect(list.getByRole('listitem').first()).toContainText('دلوقتي');
  // The photo comes once, separately from the list.
  await expect(list.getByRole('listitem').first().locator('img')).toHaveCount(1);
  expect(calls(state, 'POST', '/rest/v1/rpc/admin_member_avatars')).toHaveLength(1);
  // Filter by governorate.
  await page.getByRole('button', { name: 'القاهرة (1)' }).click();
  await expect(list.getByRole('listitem')).toHaveCount(1);
  await expect(list.getByRole('listitem').first()).toContainText('سعيد حسن');
  await page.getByRole('button', { name: 'كل المحافظات (2)' }).click();
  await expectNoHorizontalScroll(page);
  await snap(page, info, '49-admin-online');
  await expectAccessible(page);
  // A notice to one member from the ⋮ menu.
  await page.getByRole('button', { name: 'إجراءات منى علي' }).click();
  await page.getByRole('button', { name: 'ابعتله إشعار' }).click();
  const sheet = page.getByRole('dialog', { name: 'إشعار لـ منى علي' });
  await sheet.getByLabel('العنوان').fill('عرض النهارده');
  await sheet.getByLabel('الرسالة').fill('خصم على كل الكروت');
  await sheet.getByRole('button', { name: 'ابعت' }).click();
  await expect(page.getByText('اتبعت لـ منى علي ✓')).toBeVisible();
  const sent = calls(state, 'POST', '/rest/v1/rpc/admin_notify_member');
  expect(sent).toHaveLength(1);
  expect(sent[0]?.body).toMatchObject({
    p_phone: '01010000000',
    p_title: 'عرض النهارده',
    p_body: 'خصم على كل الكروت',
  });
});

test('registered: search, then ban with days and reason from the ⋮ menu', async ({
  page,
}, info) => {
  const state = await openAdmin(page, '/#/admin/registered');
  await expect(page.getByText('2 مسجل • 0 موقوف')).toBeVisible();
  await page.getByLabel('دوّر بالاسم أو الرقم').fill('منى');
  await expect(page.getByText('1 مسجل • 0 موقوف')).toBeVisible();
  await snap(page, info, '41-admin-registered');
  await expectAccessible(page);
  await page.getByRole('button', { name: 'إجراءات منى علي' }).click();
  await page.getByRole('button', { name: 'إيقاف' }).click();
  const ban = page.getByRole('dialog', { name: 'إيقاف منى علي' });
  await ban.getByLabel('المدة (أيام)').fill('7');
  await ban.getByLabel('السبب (بيظهر له)').fill('سبام');
  await ban.getByRole('button', { name: 'أوقف' }).click();
  await expect(page.getByText('اتوقف الحساب ✓')).toBeVisible();
  expect(calls(state, 'POST', '/rest/v1/rpc/admin_member_action').at(-1)?.body).toEqual({
    p_phone: '01010000000',
    p_action: 'ban',
    p_days: 7,
    p_reason: 'سبام',
  });
});

test('all numbers: paged from the server, new only, CSV export', async ({ page }) => {
  const state = await openAdmin(page, '/#/admin/numbers');
  await expect(page.getByText('7 رقم', { exact: false })).toBeVisible();
  await page.getByLabel('الجديد بس').check();
  await expect(page.getByText('3 رقم', { exact: false })).toBeVisible();
  expect(calls(state, 'GET', '/rest/v1/members').at(-1)?.query).toContain('is_new=eq.true');
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'تحميل Excel (CSV)' }).click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/^fed-wastafid-numbers-\d{4}-\d{2}-\d{2}\.csv$/);
  const text = await (await import('node:fs/promises')).readFile(await file.path(), 'utf8');
  expect(text.startsWith('﻿"الاسم","رقم الهاتف","الداعي","الحالة"')).toBe(true);
  expect(text).toContain('"منى علي","01010000000"');
});

test('ads: add a YouTube link, reorder, stop now', async ({ page }, info) => {
  const state = await openAdmin(page, '/#/admin/ads');
  await expect(page.getByText('منتهي')).toBeVisible();
  await expect(page.getByText('30 فتح من 7 عضو')).toBeVisible();
  await snap(page, info, '42-admin-ads');
  await expectAccessible(page);

  await page.getByRole('button', { name: 'إعلان جديد' }).click();
  const form = page.getByRole('dialog', { name: 'إعلان جديد' });
  await form
    .getByRole('button', {
      name: 'رابط',
    })
    .click();
  const urlField = form.getByLabel('رابط الفيديو أو الصورة');
  // A Facebook page (not a video or a post) can't be played inside the app.
  await urlField.fill('https://www.facebook.com/x');
  await form.getByRole('button', { name: 'نشر الإعلان' }).click();
  await expect(form.getByRole('alert')).toContainText('مايشتغلش جوه التطبيق');
  await urlField.fill('youtu.be/dQw4w9WgXcQ');
  await form.getByLabel('العنوان').fill('فيديو العرض');
  await form.getByRole('button', { name: 'مطاعم' }).click();
  await form.getByLabel('يظهر في').selectOption('الجيزة');
  await form.getByRole('button', { name: '2 أسبوع' }).click();
  await form.getByRole('button', { name: 'نشر الإعلان' }).click();
  await expect(page.getByText('اتحفظ الإعلان ✓')).toBeVisible();
  const created = calls(state, 'POST', '/rest/v1/ads').at(-1)?.body as Record<string, unknown>;
  expect(created).toMatchObject({
    url: 'https://youtu.be/dQw4w9WgXcQ',
    media_type: '',
    title: 'فيديو العرض',
    category_id: 'cat-food',
    governorate: 'الجيزة',
    // After the three fixture ads (the third is an advertiser's, waiting for review).
    sort_order: 4,
  });
  expect(Date.parse(String(created.expires_at)) - Date.now()).toBeGreaterThan(13 * 86_400_000);

  await page.getByRole('button', { name: 'لتحت: خصم 30% على الشحن' }).click();
  // Moving renumbers the three ads in the list.
  await expect.poll(() => calls(state, 'PATCH', '/rest/v1/ads').length).toBe(3);
  await page.getByRole('button', { name: 'وقّف النشر دلوقتي' }).first().click();
  // Stopping asks first, inside the app.
  await page
    .getByRole('dialog', { name: /توقّف/ })
    .getByRole('button', { name: 'وقّف النشر دلوقتي' })
    .click();
  await expect(page.getByText('اتوقف النشر ✓')).toBeVisible();
});

test('ads: upload an image file to storage', async ({ page }) => {
  const state = await openAdmin(page, '/#/admin/ads');
  await page.getByRole('button', { name: 'إعلان جديد' }).click();
  const form = page.getByRole('dialog', { name: 'إعلان جديد' });
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
    'base64',
  );
  await form
    .getByLabel('اختار صورة أو فيديو')
    .setInputFiles({ name: 'offer.png', mimeType: 'image/png', buffer: png });
  await form.getByRole('button', { name: 'نشر الإعلان' }).click();
  await expect(page.getByText('اتحفظ الإعلان ✓')).toBeVisible();
  expect(
    state.calls.some(
      (c) => c.path.startsWith('/storage/v1/object/ads/admin/') && c.path.endsWith('.png'),
    ),
  ).toBe(true);
  expect(calls(state, 'POST', '/rest/v1/ads').at(-1)?.body).toMatchObject({ media_type: 'image' });
});

test('rewards: edit draw settings and secret codes, draw now', async ({ page }, info) => {
  const state = await openAdmin(page, '/#/admin/rewards');
  await expect(page.getByText('🎡 مفتوح: 4 من 10')).toBeVisible();
  await page.getByRole('button', { name: 'تعديل الجايزة' }).click();
  const form = page.getByRole('dialog', { name: 'تعديل الجايزة' });
  await expect(form.getByLabel(/أكواد الجايزة/)).toHaveValue('CODE-1');
  await form.getByLabel('عدد الفايزين').fill('2');
  // Countdown once full: 59 minutes by default, up to 23:59.
  await expect(form.getByLabel('ساعات')).toHaveValue('0');
  await expect(form.getByLabel('دقايق')).toHaveValue('59');
  await form.getByLabel('ساعات').fill('24');
  await form.getByRole('button', { name: 'احفظ الجايزة' }).click();
  await expect(form.getByRole('alert')).toHaveText('المدة لازم تكون من دقيقة لحد 23:59');
  await form.getByLabel('ساعات').fill('2');
  await form.getByLabel('دقايق').fill('30');
  await form.getByLabel(/أكواد الجايزة/).fill('CODE-1\nCODE-2');
  await expect(form.getByRole('radio', { name: 'عام' })).toBeChecked();
  await form.getByRole('radio', { name: 'مخصص للبث' }).check();
  await snap(page, info, '43-admin-reward-form', false);
  await form.getByLabel('اسم الجايزة').scrollIntoViewIfNeeded();
  await snap(page, info, '198-admin-prize-where', false);
  await form.getByRole('button', { name: 'احفظ الجايزة' }).click();
  await expect(page.getByText('اتحفظت الجايزة ✓')).toBeVisible();
  expect(calls(state, 'PATCH', '/rest/v1/rewards').at(-1)?.body).toMatchObject({
    winners_count: 2,
    min_participants: 10,
    points: 5,
    countdown_minutes: 150,
    live_only: true,
  });
  expect(calls(state, 'POST', '/rest/v1/reward_secrets').at(-1)?.body).toMatchObject({
    reward_id: 'rw-1',
    prize_codes: 'CODE-1\nCODE-2',
  });

  await page.getByRole('button', { name: 'اسحب دلوقتي' }).click();
  await page
    .getByRole('dialog', { name: 'تسحب دلوقتي؟' })
    .getByRole('button', { name: 'اسحب دلوقتي' })
    .click();
  await expect(page.getByText('اتسحبت ✓')).toBeVisible();
  expect(calls(state, 'POST', '/rest/v1/rpc/admin_draw_action').at(-1)?.body).toEqual({
    p_reward_id: 'rw-1',
    p_action: 'draw_now',
  });
});

test('settings: validates and saves point rules', async ({ page }, info) => {
  const state = await openAdmin(page, '/#/admin/settings');
  await expect(page.getByLabel('نقاط كل تسجيل من رابط عضو')).toHaveValue('5');
  await page.getByLabel('رابط الموقع العام (https://…)').fill('http://not-secure.test');
  await page.getByRole('button', { name: 'احفظ الإعدادات' }).click();
  await expect(page.getByText('الرابط لازم يبدأ بـ https://')).toBeVisible();
  await page.getByLabel('رابط الموقع العام (https://…)').fill('https://fed.example/');
  await page.getByLabel('الحد الأقصى اليومي (فتح + تسجيل)').fill('30');
  await page.getByRole('button', { name: 'احفظ الإعدادات' }).click();
  await expect(page.getByText('اتحفظ ✓')).toBeVisible();
  const saved = calls(state, 'POST', '/rest/v1/settings').at(-1)?.body as {
    key: string;
    value: unknown;
  }[];
  expect(saved).toEqual(
    expect.arrayContaining([
      { key: 'daily_points_cap', value: 30 },
      { key: 'public_url', value: 'https://fed.example/' },
    ]),
  );
  await snap(page, info, '44-admin-settings');
  await expectAccessible(page);
});

test('notifications can be cleared; the old claims tab is gone; logout hides the tab', async ({
  page,
}) => {
  const state = await openAdmin(page, '/#/admin/notifications');
  await expect(page.getByText('منى علي (01010000000) انضم للتطبيق')).toBeVisible();
  await page.getByRole('button', { name: 'امسح الكل' }).click();
  await page
    .getByRole('dialog', { name: 'تمسح كل الإشعارات؟' })
    .getByRole('button', { name: 'امسح الكل' })
    .click();
  await expect(page.getByText('اتمسحت ✓')).toBeVisible();
  expect(calls(state, 'DELETE', '/rest/v1/admin_notifications')).toHaveLength(1);

  // The legacy redemption log was dropped from the admin (old links fall back to the overview).
  await expect(page.getByRole('link', { name: 'الطلبات القديمة' })).toHaveCount(0);
  await page.goto('/#/admin/claims');
  await expect(page).toHaveURL(/#\/admin$/);

  await page.getByRole('button', { name: 'خروج من الإدارة' }).click();
  await expect(page.getByRole('link', { name: 'الإدارة' })).toHaveCount(0);
});

test('a member without admin rights does not see the admin tab', async ({ page }) => {
  await mockApi(page);
  await mockAdmin(page, adminState());
  await page.goto('/#/admin');
  await expect(page.getByRole('link', { name: 'الإدارة' })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'دخول الإدارة' })).toBeVisible();
});

test('advertisers: grant the role, approve a pending ad, review a member reward', async ({
  page,
}, info) => {
  const state = await openAdmin(page, '/#/admin/registered');
  await page.getByRole('button', { name: 'إجراءات منى علي' }).click();
  await page.getByRole('button', { name: 'اديله صلاحية معلن' }).click();
  await expect(page.getByText('بقى معلن ✓')).toBeVisible();
  expect(calls(state, 'POST', '/rest/v1/rpc/admin_set_member_roles_v2').at(-1)?.body).toEqual({
    p_phone: '01010000000',
    p_advertise: true,
    p_rewards: true,
    p_coupons: true,
  });

  // The advertiser's ad waits in the ads section, with who sent it.
  await page.goto('/#/admin/ads');
  await expect(page.getByText(/إعلان مستني موافقتك/)).toBeVisible();
  const pending = page.getByRole('listitem').filter({ hasText: 'عرض من معلن' });
  await expect(pending.getByText('مستني موافقة')).toBeVisible();
  await expect(pending.getByText(/من: سعيد حسن/)).toBeVisible();
  await snap(page, info, '45-admin-pending-ad');
  await expectAccessible(page);
  // The admin can play the ad before approving it.
  await pending.getByRole('button', { name: /معاينة/ }).click();
  const preview = page.getByRole('dialog', { name: 'معاينة الإعلان' });
  await expect(preview.getByText('عرض من معلن').first()).toBeVisible();
  await preview.getByRole('button', { name: 'تمام' }).click();
  await expect(preview).toHaveCount(0);
  await pending.getByRole('button', { name: 'وافق وانشر' }).click();
  await expect(page.getByText('اتنشر ✓')).toBeVisible();
  expect(calls(state, 'PATCH', '/rest/v1/ads').at(-1)?.body).toEqual({
    status: 'published',
    review_note: '',
  });

  // A member's reward request, with its owner, in the rewards section.
  await page.goto('/#/admin/rewards');
  const request = page.getByRole('listitem').filter({ hasText: 'كارت 50 جنيه' });
  await expect(request.getByText(/من: سعيد حسن/)).toBeVisible();
  await expect(request.getByText(/1 ساعة و 30 دقيقة/)).toBeVisible();
  await request.getByRole('button', { name: 'ارفض' }).click();
  const reject = page.getByRole('dialog', { name: 'ترفض «كارت 50 جنيه»؟' });
  await reject.getByLabel('السبب (اختياري)').fill('الأكواد ناقصة');
  await reject.getByRole('button', { name: 'ارفض' }).click();
  await expect(page.getByText('اترفض')).toBeVisible();
  expect(calls(state, 'POST', '/rest/v1/rpc/admin_review_reward_request').at(-1)?.body).toEqual({
    p_id: 'rq-1',
    p_approve: false,
    p_note: 'الأكواد ناقصة',
  });
});

test('coupons and fraud signals: approve an advertiser coupon, open a suspicious account', async ({
  page,
}, info) => {
  const state = await openAdmin(page, '/#/admin/coupons');
  await expect(page.getByText(/كوبون مستني موافقتك/)).toBeVisible();
  const row = page.getByRole('listitem').filter({ hasText: 'خصم 10% من سعيد' });
  await expect(row.getByText(/من: سعيد حسن/)).toBeVisible();
  await row.getByRole('button', { name: 'وافق وانشر' }).click();
  await expect(page.getByText('اتنشر ✓')).toBeVisible();
  expect(calls(state, 'PATCH', '/rest/v1/coupons').at(-1)?.body).toEqual({
    status: 'published',
    review_note: '',
  });

  await page.goto('/#/admin/fraud');
  await expect(page.getByRole('heading', { name: /تسجيلات كتير من نفس الشبكة/ })).toBeVisible();
  await expect(page.getByText('5 تسجيل')).toBeVisible();
  await snap(page, info, '46-admin-fraud');
  await expectAccessible(page);
  await page.getByRole('link', { name: 'افتح' }).click();
  await expect(page.getByLabel('دوّر بالاسم أو الرقم')).toHaveValue('01010000003');
});

test('coupons: the admin edits any coupon and deletes any of them', async ({ page }, info) => {
  const state = await openAdmin(page, '/#/admin/coupons');
  // 2 of 50 were sold and one buyer still waits: no new round yet.
  const sold = page.getByRole('listitem').filter({ hasText: 'كارت شحن ٥٠' });
  await expect(sold.getByRole('button', { name: 'جولة جديدة' })).toHaveCount(0);
  await sold.getByRole('button', { name: 'تعديل' }).click();
  const form = page.getByRole('dialog', { name: 'تعديل الكوبون' });
  await form.getByLabel('العدد').fill('1');
  await form.getByRole('button', { name: 'احفظ التعديل' }).click();
  await expect(form.getByText(/العدد مايقلّش عن اللي اتباع/)).toBeVisible();
  await form.getByLabel('العدد').fill('60');
  await form.getByRole('button', { name: 'احفظ التعديل' }).click();
  await expect(page.getByText('اتعدّل الكوبون ✓')).toBeVisible();
  expect(calls(state, 'PATCH', '/rest/v1/coupons').at(-1)?.body).toMatchObject({
    title: 'كارت شحن ٥٠',
    quantity: 60,
    remaining: 58,
  });

  // Nobody bought this one yet: it can be deleted.
  const fresh = page.getByRole('listitem').filter({ hasText: 'خصم 10% من سعيد' });
  await fresh.getByRole('button', { name: 'حذف' }).click();
  await page.getByRole('dialog', { name: /حذف/ }).getByRole('button', { name: 'حذف' }).click();
  await expect(page.getByText('اتحذف الكوبون ✓')).toBeVisible();
  expect(calls(state, 'POST', '/rest/v1/rpc/admin_delete_coupon').at(-1)?.body).toEqual({
    p_id: 'cp-9',
  });

  // A buyer still waits for this one: the admin is told, and may give the points back.
  await sold.getByRole('button', { name: 'حذف' }).click();
  const confirm = page.getByRole('dialog', { name: /حذف/ });
  await expect(confirm.getByText(/مشترين لسه ما استلموش/)).toBeVisible();
  await expect(confirm.getByRole('checkbox', { name: /رجّع النقاط/ })).toBeChecked();
  await snap(page, info, '47-admin-coupon-delete-waiting');
  await expectAccessible(page);
  await confirm.getByRole('button', { name: 'حذف' }).click();
  await expect(sold).toHaveCount(0);
  expect(calls(state, 'POST', '/rest/v1/rpc/admin_delete_coupon_v2').at(-1)?.body).toEqual({
    p_id: 'cp-8',
    p_refund: true,
  });
});

test('coupon buyers: tick all and hand over together', async ({ page }, info) => {
  const state = await openAdmin(page, '/#/admin/coupons');
  state.redemptions.push({ ...state.redemptions[1], id: 'rd-3', code: 'FW-EF56' });
  await page.getByRole('button', { name: /المشترين/ }).click();
  const buyers = page.getByRole('dialog', { name: /مين اشترى/ });
  await buyers.getByRole('checkbox', { name: /FW-CD34/ }).check();
  await expect(buyers.getByRole('button', { name: /تم التسليم للمحدد/ })).toBeVisible();
  await buyers.getByRole('checkbox', { name: 'حدّد الكل' }).check();
  await snap(page, info, '48-admin-coupon-deliver-all');
  await expectAccessible(page);
  await buyers.getByRole('button', { name: /تم التسليم للكل/ }).click();
  await page
    .getByRole('dialog', { name: /تأكيد تسليم/ })
    .getByRole('button', { name: 'تم التسليم' })
    .click();
  await expect(buyers.getByText('اتسلّم ✓')).toHaveCount(3);
  await expect(buyers.getByRole('checkbox')).toHaveCount(0);
  expect(calls(state, 'POST', '/rest/v1/rpc/admin_deliver_coupons').at(-1)?.body).toEqual({
    p_redemption_ids: ['rd-2', 'rd-3'],
  });
});

test('admin tools: points by hand, a message to everyone, coupon buyers, one notice deleted', async ({
  page,
}) => {
  const state = await openAdmin(page, '/#/admin/registered');
  // Points for one member, with the reason they see.
  await page
    .getByRole('button', { name: /منى علي/ })
    .first()
    .click();
  await page.getByRole('button', { name: 'تعديل النقاط' }).click();
  const points = page.getByRole('dialog', { name: 'نقاط منى علي' });
  await points.getByLabel('عدد النقاط').fill('50');
  await points.getByLabel('السبب (بيظهر له)').fill('جايزة المسابقة');
  await points.getByRole('button', { name: 'ضيف' }).click();
  await expect(page.getByText(/رصيده بقى/)).toBeVisible();
  expect(calls(state, 'POST', '/rest/v1/rpc/admin_adjust_points').at(-1)?.body).toEqual({
    p_phone: '01010000000',
    p_delta: 50,
    p_reason: 'جايزة المسابقة',
  });

  // A message to every member, and one admin notice deleted.
  await page.goto('/#/admin/notifications');
  await page.getByLabel('العنوان').fill('عرض النهارده');
  await page.getByLabel('الرسالة').fill('خصم على كل الكروت');
  await page.getByRole('button', { name: 'ابعت للكل' }).click();
  // Sending to everyone can't be undone: the app asks first.
  expect(calls(state, 'POST', '/rest/v1/rpc/admin_broadcast_v3')).toHaveLength(0);
  await page
    .getByRole('dialog', { name: 'تبعت الإشعار لكل الأعضاء؟' })
    .getByRole('button', { name: 'ابعت للكل' })
    .click();
  await expect(page.getByText(/اتبعت لـ/)).toBeVisible();
  expect(calls(state, 'POST', '/rest/v1/rpc/admin_broadcast_v3')).toHaveLength(1);
  expect(calls(state, 'POST', '/rest/v1/rpc/admin_broadcast_v3')[0]?.body).toEqual({
    p_title: 'عرض النهارده',
    p_body: 'خصم على كل الكروت',
  });

  // Also on Home, with a button to the coupons.
  await page.getByLabel('العنوان').fill('كوبونات جديدة');
  await page.getByRole('checkbox', { name: /اعرضه كمان في الصفحة الرئيسية/ }).check();
  await page.getByLabel('زر على الكارت (اختياري)').selectOption('coupons');
  await page.getByLabel('الكلام اللي على الزر (اختياري)').fill('شوف الكوبونات');
  await page.getByRole('button', { name: 'ابعت للكل' }).click();
  await page
    .getByRole('dialog', { name: 'تبعت الإشعار لكل الأعضاء؟' })
    .getByRole('button', { name: 'ابعت للكل' })
    .click();
  await expect
    .poll(() => calls(state, 'POST', '/rest/v1/rpc/admin_broadcast_v3').at(-1)?.body)
    .toEqual({
      p_title: 'كوبونات جديدة',
      p_body: '',
      p_on_home: true,
      p_button: 'coupons',
      p_button_label: 'شوف الكوبونات',
    });
  await page
    .getByRole('button', { name: /^امسح:/ })
    .first()
    .click();
  await page.getByRole('dialog', { name: /تمسح/ }).getByRole('button', { name: 'امسح' }).click();
  await expect(page.getByText('اتمسح ✓')).toBeVisible();
  expect(calls(state, 'DELETE', '/rest/v1/admin_notifications')).toHaveLength(1);

  // Who bought a coupon.
  await page.goto('/#/admin/coupons');
  const sold = page.getByRole('listitem').filter({ hasText: 'كارت شحن ٥٠' });
  await sold.getByRole('button', { name: /المشترين/ }).click();
  const buyers = page.getByRole('dialog', { name: /مين اشترى/ });
  await expect(buyers.getByText('FW-AB12')).toBeVisible();
  await expect(buyers.getByText('اتسلّم ✓')).toBeVisible();
  await expect(buyers.getByText('FW-CD34')).toBeVisible();
  // The code shown at the shop: «تم التسليم», after an in-app confirmation.
  await buyers.getByRole('button', { name: 'تم التسليم' }).click();
  await page
    .getByRole('dialog', { name: /تأكيد تسليم الكود/ })
    .getByRole('button', { name: 'تم التسليم' })
    .click();
  await expect(page.getByText('اتسجّل التسليم ✓')).toBeVisible();
  expect(calls(state, 'POST', '/rest/v1/rpc/admin_deliver_coupon').at(-1)?.body).toEqual({
    p_redemption_id: 'rd-2',
  });
  await expect(buyers.getByText('اتسلّم ✓')).toHaveCount(2);

  // Everyone got theirs: «جولة جديدة» and «حذف» show up; the round starts after a form.
  await page.keyboard.press('Escape');
  await sold.getByRole('button', { name: 'جولة جديدة' }).click();
  const round = page.getByRole('dialog', { name: /جولة جديدة/ });
  await round.getByLabel('العدد').fill('20');
  await round.getByRole('button', { name: 'جولة جديدة' }).click();
  await expect(page.getByText('بدأت جولة جديدة ✓')).toBeVisible();
  expect(calls(state, 'POST', '/rest/v1/rpc/admin_coupon_new_round').at(-1)?.body).toMatchObject({
    p_id: 'cp-8',
    p_quantity: 20,
  });

  // Stopping a sale asks first.
  await sold.getByRole('button', { name: 'وقّف البيع' }).click();
  await expect(page.getByRole('dialog', { name: /توقّف بيع/ })).toBeVisible();
});

test('advertiser requests: approve one; categories can be added and approved', async ({ page }) => {
  const state = await openAdmin(page, '/#/admin/advertisers');
  await page.getByRole('tab', { name: /^الطلبات/ }).click();
  const request = page.getByRole('listitem').filter({ hasText: 'مطعم كريم' });
  await expect(request.getByText('الفئة: مطاعم')).toBeVisible();
  await request.getByRole('button', { name: 'وافق وخليه معلن' }).click();
  await page
    .getByRole('dialog', { name: /توافق على/ })
    .getByRole('button', { name: 'وافق وخليه معلن' })
    .click();
  await expect(page.getByText('بقى معلن ✓')).toBeVisible();
  expect(
    calls(state, 'POST', '/rest/v1/rpc/admin_review_advertiser_request').at(-1)?.body,
  ).toMatchObject({ p_id: 'ar-1', p_approve: true });

  // A category suggested by an advertiser, approved by the admin.
  await page.getByRole('tab', { name: 'الفئات' }).click();
  const sweets = page.getByRole('listitem').filter({ hasText: 'حلويات' });
  await expect(sweets.getByText('مقترحة من معلن')).toBeVisible();
  await sweets.getByRole('button', { name: 'وافق وانشر' }).click();
  await expect(page.getByText('اتنشرت الفئة ✓')).toBeVisible();
  expect(calls(state, 'PATCH', '/rest/v1/ad_categories').at(-1)?.body).toEqual({
    status: 'active',
  });

  await page.getByRole('button', { name: 'فئة جديدة' }).click();
  const form = page.getByRole('dialog', { name: 'فئة جديدة' });
  await form.getByLabel('اسم الفئة').fill('عقارات');
  await form.getByRole('button', { name: 'احفظ الفئة' }).click();
  await expect(page.getByText('اتحفظت الفئة ✓')).toBeVisible();
  expect(calls(state, 'POST', '/rest/v1/ad_categories').at(-1)?.body).toMatchObject({
    name: 'عقارات',
    status: 'active',
  });
});

test('an ad keeps its place and views when its picture or video is replaced', async ({ page }) => {
  const state = await openAdmin(page, '/#/admin/ads');
  await page.getByRole('button', { name: 'تعديل الإعلان' }).first().click();
  const form = page.getByRole('dialog', { name: 'تعديل الإعلان' });
  await form.getByRole('button', { name: 'غيّر الصورة أو الفيديو (اختياري)' }).click();
  await form.getByRole('button', { name: 'رابط' }).click();
  await form.getByLabel('رابط الفيديو أو الصورة').fill('https://youtu.be/dQw4w9WgXcQ');
  await form.getByRole('button', { name: 'احفظ التعديل' }).click();
  await expect(page.getByText('اتحفظ الإعلان ✓')).toBeVisible();
  expect(calls(state, 'PATCH', '/rest/v1/ads').at(-1)?.body).toMatchObject({
    url: 'https://youtu.be/dQw4w9WgXcQ',
    media_type: '',
  });
});

test('advertisers: a list with numbers and the same «⋮» menu as the registered members', async ({
  page,
}) => {
  const state = await openAdmin(page, '/#/admin/advertisers');
  // Three tabs: the advertisers first, the pending requests counted on theirs.
  await expect(page.getByRole('tab', { name: 'المعلنين' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(page.getByRole('tab', { name: /^الطلبات/ })).toContainText('1');
  const row = page.getByRole('listitem').filter({ hasText: 'متجر النور' });
  await expect(row.getByText(/الإعلانات:\D*2\D*شغّالة من\D*4/)).toBeVisible();
  await expect(row.getByText(/\D1\D* مستني موافقة/)).toBeVisible();
  await expect(row.getByText(/👥\D*12/)).toBeVisible();
  await row.getByRole('button', { name: 'إجراءات متجر النور' }).click();
  const menu = page.getByRole('dialog', { name: 'متجر النور' });
  for (const name of [
    'كلّمه على واتساب',
    'صفحة المعلن',
    'تعديل النقاط',
    'إيقاف',
    'خروج من كل الأجهزة',
    'إعادة تعيين الكود',
    'حذف الحساب',
  ])
    await expect(menu.getByText(name, { exact: true })).toBeVisible();
  await menu.getByRole('button', { name: 'كلّمه على واتساب' }).waitFor();
  expect(state.calls.some((c) => c.path.endsWith('/rpc/admin_advertisers'))).toBe(true);
  // Search by name.
  await menu.getByRole('button', { name: 'اقفل' }).click();
  await page.getByLabel('دوّر بالاسم أو الرقم').fill('غير موجود');
  await expect(page.getByText('مفيش معلنين لسه')).toBeVisible();
});

test('«ميلادي» numbers for the admin', async ({ page }) => {
  await openAdmin(page, '/#/admin/birthday');
  await expect(page.getByText('سجّلوا ميلادهم')).toBeVisible();
  await expect(page.getByText('نسبة التسجيل: 30%')).toBeVisible();
  await expect(page.getByText('أكتر المحافظات تسجيلًا')).toBeVisible();
  await expect(page.getByText('1. القليوبية')).toBeVisible();
  await expect(page.getByText('رحلة للغردقة')).toBeVisible();
  await expectAccessible(page);
});

test('«ميلادي»: switch it off, and clear a wrong birthday from the member menu', async ({
  page,
}) => {
  const state = await openAdmin(page, '/#/admin/birthday');
  await expect(page.getByText('ميلادي شغّالة')).toBeVisible();
  await page.getByRole('button', { name: 'أوقفها' }).click();
  await expect(page.getByText('ميلادي اتوقفت ✓')).toBeVisible();
  const saved = calls(state, 'POST', '/rest/v1/settings').at(-1)?.body;
  expect(JSON.stringify(saved)).toContain('birthday_enabled');

  await page.goto('/#/admin/registered');
  await page.getByRole('button', { name: 'إجراءات منى علي' }).click();
  await page.getByRole('button', { name: 'مسح تاريخ الميلاد' }).click();
  await page
    .getByRole('dialog', { name: 'تمسح تاريخ ميلاد منى علي؟' })
    .getByRole('button', { name: 'مسح تاريخ الميلاد' })
    .click();
  await expect(page.getByText('اتمسح تاريخ الميلاد ✓')).toBeVisible();
  expect(calls(state, 'POST', '/rest/v1/rpc/admin_reset_birthday').at(-1)?.body).toEqual({
    p_phone: '01010000000',
  });
});

test('«مصادر النقاط»: how many «خواطر» pay a member in a day', async ({ page }, info) => {
  await mockApi(page);
  const state = await mockAdmin(page);
  await page.route('**/rest/v1/rpc/points_sources', (route) =>
    route.fulfill({ json: [{ key: 'post', on: true, points: 15 }] }),
  );
  await adminSignedIn(page);
  await page.goto('/#/admin/pointsSources');
  const field = page.getByLabel('أقصى عدد خواطر بنقاط في اليوم');
  await expect(field).toHaveValue('0');
  await field.fill('3');
  // The broadcast's rules, in the same place.
  await page.getByLabel(/كام نقرة تفاعل/).fill('50');
  await page.getByLabel('أقصى نقاط من البث في اليوم').fill('25');
  await expectNoHorizontalScroll(page);
  await expectAccessible(page);
  await snap(page, info, 'admin-posts-cap');
  await page.getByRole('button', { name: 'حفظ', exact: false }).click();
  await expect.poll(() => calls(state, 'POST', '/rest/v1/settings').length).toBe(1);
  expect(calls(state, 'POST', '/rest/v1/settings')[0]?.body).toEqual(
    expect.arrayContaining([
      { key: 'khawater_daily_posts_cap', value: 3 },
      { key: 'khawater_daily_points_cap', value: 150 },
      { key: 'live_taps_per_point', value: 50 },
      { key: 'live_watch_minutes', value: 10 },
      { key: 'live_daily_points_cap', value: 25 },
    ]),
  );
});

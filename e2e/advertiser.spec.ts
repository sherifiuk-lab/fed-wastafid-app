import { expect, test, type Page } from '@playwright/test';
import { expectAccessible, snap } from './helpers';
import { defaultState, mockApi, signedIn, type MockState } from './mockApi';

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

async function open(page: Page, setup: (s: MockState) => void = () => undefined) {
  const state = defaultState();
  setup(state);
  await mockApi(page, state);
  await signedIn(page, state);
  await page.goto('/#/ads');
  await expect(page.locator('#ads-title')).toBeAttached();
  return state;
}

test('each ad shows its advertiser, views, a one-line description and the right link label', async ({
  page,
}, info) => {
  await open(page, (s) => {
    s.ads[0] = {
      ...s.ads[0],
      description: 'سطر أول طويل شوية عن العرض.\nوسطر تاني فيه باقي التفاصيل والشروط.',
      advertiser: { name: 'متجر النور', avatar: '', governorate: 'أسوان' },
    };
  });
  const ad = page.getByRole('article', { name: 'إعلان 1 من 2' });
  await expect(ad.getByText('متجر النور')).toBeVisible();
  await expect(ad.getByText('· أسوان')).toBeVisible();
  await expect(ad.getByText(/^\u20661\.2k\u2069 مشاهدة$/)).toBeVisible();
  // The store link says where it goes, without «زيارة».
  await expect(ad.getByRole('link', { name: 'المتجر' })).toBeVisible();
  // Long description: one line, then «المزيد».
  await ad.getByRole('button', { name: 'المزيد' }).click();
  await expect(ad.getByText('وسطر تاني فيه باقي التفاصيل والشروط.')).toBeVisible();
  await expect(ad.getByRole('button', { name: 'أقل' })).toBeVisible();
  await snap(page, info, '12-ad-advertiser');
  await expectAccessible(page);
});

test('an ad counts a view after 2 seconds on screen', async ({ page }) => {
  const state = await open(page);
  await expect
    .poll(() => state.calls.filter((c) => c.fn === 'record_ad_view').length, { timeout: 6_000 })
    .toBeGreaterThan(0);
  expect(state.calls.find((c) => c.fn === 'record_ad_view')?.args).toEqual({
    p_ad_id: '11111111-1111-4111-8111-111111111111',
  });
  // Every app open is a visit.
  expect(state.calls.filter((c) => c.fn === 'record_visit').length).toBeGreaterThan(0);
});

test('members without roles see no publishing tools', async ({ page }) => {
  await open(page);
  await expect(page.getByRole('button', { name: '+ أنشئ إعلان' })).toHaveCount(0);
  await page.goto('/#/tree');
  await page.getByRole('button', { name: 'الحساب' }).click();
  await expect(page.getByRole('menuitem')).toHaveText([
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
});

test('an advertiser publishes an ad with a required end date, and it waits for review', async ({
  page,
}, info) => {
  const state = await open(page, (s) => {
    s.roles.advertiser = true;
  });
  await page.getByRole('button', { name: '+ نشر' }).click();
  const sheet = page.getByRole('dialog', { name: 'أنشئ إعلان' });
  await expect(sheet.getByText('الإدارة هتراجعه الأول')).toBeVisible();
  // No «من غير انتهاء» for advertisers.
  await expect(sheet.getByRole('button', { name: 'من غير انتهاء' })).toHaveCount(0);
  await sheet.getByLabel('اختار صورة أو فيديو').setInputFiles({
    name: 'offer.png',
    mimeType: 'image/png',
    buffer: PNG,
  });
  await sheet.getByLabel('العنوان').fill('خصم الشتا');
  await sheet.getByLabel('الوصف').fill('على كل الشواحن');
  await sheet.getByLabel('رابط التوجيه (المتجر أو الصفحة)').fill('https://shop.example/');
  // A new category, shown only in one governorate.
  await sheet.getByRole('button', { name: '+ فئة تانية' }).click();
  await sheet.getByLabel('اسم الفئة الجديدة').fill('شواحن');
  await sheet.getByLabel('يظهر في').selectOption('أسوان');
  await snap(page, info, '13-advertiser-form', false);
  await expectAccessible(page);
  await sheet.getByRole('button', { name: 'نشر الإعلان' }).click();
  await expect(page.getByText('اتبعت للإدارة ✓ هيوصلك إشعار لما يتنشر')).toBeVisible();

  expect(state.calls.find((c) => c.fn === 'request_ad_upload')?.args).toMatchObject({
    p_phone: '01012345678',
    p_ext: expect.stringMatching(/^(jpg|png)$/) as unknown as string,
  });
  expect(state.uploads).toHaveLength(1);
  const saved = state.calls.find((c) => c.fn === 'advertiser_save_ad_v3')?.args;
  expect(saved).toMatchObject({
    p_title: 'خصم الشتا',
    p_media_type: 'image',
    p_id: null,
    p_category_id: null,
    p_new_category: 'شواحن',
    p_governorate: 'أسوان',
  });
  expect(String(saved?.p_url)).toContain('/storage/v1/object/public/ads/members/');
  expect(Date.parse(String(saved?.p_expires_at))).toBeGreaterThan(Date.now());

  // «إعلاناتي» shows it waiting for the admin.
  const mine = page.getByRole('dialog', { name: 'إعلاناتي' });
  await expect(mine.getByText(/12.*متابع/)).toBeVisible();
  await expect(mine.getByText('خصم الشتا')).toBeVisible();
  await expect(mine.getByText('مستني موافقة')).toBeVisible();
});

test('«⋮» keeps the lists; «أنشئ» buttons are on the page, and nothing is there twice', async ({
  page,
}, info) => {
  const state = await open(page, (s) => {
    s.roles = { advertiser: true, rewards: true, needs_approval: true };
  });
  await page.goto('/#/tree');
  await page.getByRole('button', { name: 'الحساب' }).click();
  await expect(page.getByRole('menuitem')).toHaveText([
    /مستوى 2 · نشيط/,
    '📤 شارك بروفايلك',
    'نشاطي في البث',
    /^الخط وحجم الكلام/,
    'كوبوناتي (معلن)',
    'مساعدينك في التسليم',
    'جوايزي',
    'تعديل البروفايل',
    'غيّر الكود السري',
    'تسجيل الخروج',
    'سياسة الخصوصية',
    'الشروط وقواعد السحوبات',
    '🔄 حدّث الموقع',
    'احذف حسابي',
  ]);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: /أنشئ إعلان/ })).toHaveCount(1);
  await page.getByRole('button', { name: 'أنشئ جايزة' }).click();
  const form = page.getByRole('dialog', { name: 'أنشئ جايزة' });
  await form.getByLabel('اسم الجايزة').fill('كارت 100');
  await form.getByLabel('ساعات').fill('1');
  await form.getByLabel('دقايق').fill('30');
  // Where members join: anywhere, unless the advertiser keeps it for their broadcast.
  await expect(form.getByRole('radio', { name: 'عام' })).toBeChecked();
  await form.getByRole('radio', { name: 'مخصص للبث' }).check();
  await expect(form.getByText(/ابدأ البث وثبّت الجايزة/)).toBeVisible();
  await form.getByLabel('اسم الجايزة').scrollIntoViewIfNeeded();
  await snap(page, info, '195-prize-where', false);
  await expectAccessible(page);
  await form.getByRole('button', { name: 'ابعت الجايزة' }).click();
  await expect(page.getByText('اتبعتت الجايزة للإدارة ✓')).toBeVisible();
  expect(state.calls.find((c) => c.fn === 'member_submit_reward_v3')?.args).toMatchObject({
    p_title: 'كارت 100',
    p_countdown: 90,
    p_points: 10,
    p_live_only: true,
  });
  const mine = page.getByRole('dialog', { name: 'جوايزي' });
  await expect(mine.getByText('مستني موافقة')).toBeVisible();
  await expect(mine.getByText('🔴 للبث بس')).toBeVisible();
});

test('the ads feed comes without photos; each advertiser photo is asked for once', async ({
  page,
}) => {
  const photo =
    'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"><rect width="8" height="8" fill="red"/></svg>';
  const state = await open(page, (s) => {
    for (const ad of s.ads) {
      ad.advertiser = { name: 'متجر النور', avatar: photo, governorate: 'أسوان' };
    }
  });
  const ad = page.getByRole('article', { name: 'إعلان 1 من 2' });
  await expect(ad.getByText('متجر النور')).toBeVisible();
  // The photo reaches the card through advertiser_avatars, not through the feed.
  await expect(ad.locator('img[src^="data:image/svg"]').first()).toBeVisible();
  const asked = state.calls.filter((c) => c.fn === 'advertiser_avatars');
  expect(asked).toHaveLength(1);
  expect(state.calls.some((c) => c.fn === 'ads_feed_v4')).toBe(true);
  expect(state.calls.some((c) => c.fn === 'ads_feed')).toBe(false);
});

test('«نشر» asks a member to become an advertiser: name, number, category', async ({
  page,
}, info) => {
  const state = await open(page);
  await page.getByRole('button', { name: '+ نشر' }).click();
  const sheet = page.getByRole('dialog', { name: 'انشر إعلانك معانا' });
  await expect(sheet.getByLabel('كمّل باسمي: منى علي')).toBeChecked();
  await sheet.getByLabel('اسم تاني (اسم محلك أو شركتك)').check();
  await sheet.getByLabel('الاسم', { exact: true }).fill('مطبخ منى');
  await sheet.getByLabel('رقم تاني').check();
  await sheet.getByLabel('رقم الموبايل').fill('0111 222 3333');
  await sheet.getByRole('button', { name: 'قدّم الطلب' }).click();
  await expect(sheet.getByRole('alert')).toHaveText('اختار فئة إعلاناتك أو اكتب فئة جديدة');
  await sheet.getByRole('button', { name: 'مطاعم' }).click();
  await snap(page, info, '25-advertiser-request', false);
  await expectAccessible(page);
  await sheet.getByRole('button', { name: 'قدّم الطلب' }).click();
  await expect(sheet.getByText('طلبك وصل للإدارة ✓')).toBeVisible();
  await expect(sheet.getByText(/خلال ساعة/)).toBeVisible();
  expect(state.calls.find((c) => c.fn === 'request_advertiser')?.args).toEqual({
    p_phone: '01012345678',
    p_name: 'مطبخ منى',
    p_contact_phone: '01112223333',
    p_category_id: 'cat-food',
    p_new_category: '',
  });
});

test('ad tabs: one per category with its count, the fullest first; a tab puts its ads first', async ({
  page,
}, info) => {
  await open(page, (s) => {
    const base = s.ads[0];
    s.ads = [
      { ...base, id: 'a1', title: 'عرض شركة', category_id: 'cat-companies' },
      { ...base, id: 'a2', title: 'وجبة اليوم', category_id: 'cat-food' },
      { ...base, id: 'a3', title: 'بيتزا', category_id: 'cat-food' },
      { ...base, id: 'a4', title: 'بلا فئة' },
      // Only for Aswan: a member from Giza doesn't see it.
      { ...base, id: 'a5', title: 'عرض أسوان', category_id: 'cat-food', governorate: 'أسوان' },
      {
        ...base,
        id: 'a6',
        title: 'لسه نازل',
        category_id: 'cat-stars',
        created_at: new Date().toISOString(),
      },
    ];
  });
  const tabs = page.getByRole('group', { name: 'فئات الإعلانات' });
  await expect(tabs.getByRole('button')).toHaveText([
    '+ نشر',
    'جديد 1',
    'مطاعم 2',
    'شركات 1',
    'مشاهير 1',
  ]);
  await snap(page, info, '26-ad-tabs');
  await tabs.getByRole('button', { name: 'مطاعم 2' }).click();
  await expect(tabs.getByRole('button', { name: 'مطاعم 2' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(page.getByRole('article', { name: 'إعلان 1 من 5' }).getByRole('heading')).toHaveText(
    'وجبة اليوم',
  );
  await expect(page.getByRole('article', { name: 'إعلان 2 من 5' }).getByRole('heading')).toHaveText(
    'بيتزا',
  );
  // The same tab again: back to the usual order.
  await tabs.getByRole('button', { name: 'مطاعم 2' }).click();
  await expect(page.getByRole('article', { name: 'إعلان 1 من 5' }).getByRole('heading')).toHaveText(
    'عرض شركة',
  );
});

test('an advertiser marks a bought coupon as handed over, after confirming', async ({ page }) => {
  const state = await open(page, (s) => {
    s.roles.advertiser = true;
    s.couponBuyers = [
      {
        id: 'rd-9',
        name: 'أحمد',
        phone_end: '5688',
        code: 'FW-7SMT-DZQF',
        created_at: new Date().toISOString(),
        used_at: null,
      },
    ];
  });
  await page.route('**/rest/v1/rpc/my_coupon_offers_v2', (route) =>
    route.fulfill({
      status: 200,
      headers: { 'content-type': 'application/json', 'access-control-allow-origin': '*' },
      body: JSON.stringify([
        {
          id: 'cp-1',
          title: 'كنافة ببلاش',
          points_cost: 10,
          quantity: 5,
          remaining: 4,
          status: 'published',
          review_note: '',
          expires_at: null,
          redeemed: 1,
          used: 0,
        },
      ]),
    }),
  );
  await page.goto('/#/tree');
  await page.getByRole('button', { name: 'الحساب' }).click();
  await page.getByRole('menuitem', { name: 'كوبوناتي (معلن)' }).click();
  await page.getByRole('button', { name: /المشترين/ }).click();
  const buyers = page.getByRole('dialog', { name: /مين اشترى/ });
  await expect(buyers.getByText('•••5688')).toBeVisible();
  await buyers.getByRole('button', { name: 'تم التسليم' }).click();
  await page
    .getByRole('dialog', { name: /تأكيد تسليم الكود/ })
    .getByRole('button', { name: 'تم التسليم' })
    .click();
  await expect(buyers.getByText('اتسلّم ✓')).toBeVisible();
  expect(state.calls.find((c) => c.fn === 'deliver_coupon')?.args).toEqual({
    p_phone: '01012345678',
    p_redemption_id: 'rd-9',
  });
});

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
  await page.goto('/');
  await expect(page.getByText('أهلاً منى، رصيدك')).toBeVisible();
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
  // Numbers sit in LTR isolates inside the Arabic text.
  await expect(page.getByText(/^\u20662\u2069 إعلان$/)).toBeVisible();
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
  await expect(page.getByRole('button', { name: /انشر إعلان/ })).toHaveCount(0);
  await page.goto('/#/tree');
  await page.getByRole('button', { name: 'الحساب' }).click();
  await expect(page.getByRole('menuitem')).toHaveText([
    'عدّل الاسم والمحافظة',
    'غيّر الكود السري',
    'تسجيل الخروج',
    'سياسة الخصوصية',
    'الشروط وقواعد السحوبات',
    'احذف حسابي',
  ]);
});

test('an advertiser publishes an ad with a required end date, and it waits for review', async ({
  page,
}, info) => {
  const state = await open(page, (s) => {
    s.roles.advertiser = true;
  });
  await page.getByRole('button', { name: '+ انشر إعلان' }).click();
  const sheet = page.getByRole('dialog', { name: 'انشر إعلان' });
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
  await snap(page, info, '13-advertiser-form', false);
  await expectAccessible(page);
  await sheet.getByRole('button', { name: 'ابعت الإعلان' }).click();
  await expect(page.getByText('اتبعت للإدارة ✓ هيوصلك إشعار لما يتنشر')).toBeVisible();

  expect(state.calls.find((c) => c.fn === 'request_ad_upload')?.args).toMatchObject({
    p_phone: '01012345678',
    p_ext: expect.stringMatching(/^(jpg|png)$/) as unknown as string,
  });
  expect(state.uploads).toHaveLength(1);
  const saved = state.calls.find((c) => c.fn === 'advertiser_save_ad')?.args;
  expect(saved).toMatchObject({ p_title: 'خصم الشتا', p_media_type: 'image', p_id: null });
  expect(String(saved?.p_url)).toContain('/storage/v1/object/public/ads/members/');
  expect(Date.parse(String(saved?.p_expires_at))).toBeGreaterThan(Date.now());

  // «إعلاناتي» shows it waiting for the admin.
  const mine = page.getByRole('dialog', { name: 'إعلاناتي' });
  await expect(mine.getByText('خصم الشتا')).toBeVisible();
  await expect(mine.getByText('مستني موافقة')).toBeVisible();
});

test('tools live in the «⋮» menu: publish, my ads, create a reward, my rewards', async ({
  page,
}) => {
  const state = await open(page, (s) => {
    s.roles = { advertiser: true, rewards: true, needs_approval: true };
  });
  await page.goto('/#/tree');
  await page.getByRole('button', { name: 'الحساب' }).click();
  await expect(page.getByRole('menuitem')).toHaveText([
    '+ انشر إعلان',
    'إعلاناتي',
    'كوبوناتي (معلن)',
    '+ أنشئ جايزة',
    'جوايزي',
    'عدّل الاسم والمحافظة',
    'غيّر الكود السري',
    'تسجيل الخروج',
    'سياسة الخصوصية',
    'الشروط وقواعد السحوبات',
    'احذف حسابي',
  ]);
  await page.getByRole('menuitem', { name: '+ أنشئ جايزة' }).click();
  const form = page.getByRole('dialog', { name: 'أنشئ جايزة' });
  await form.getByLabel('اسم الجايزة').fill('كارت 100');
  await form.getByLabel('ساعات').fill('1');
  await form.getByLabel('دقايق').fill('30');
  await form.getByRole('button', { name: 'ابعت الجايزة' }).click();
  await expect(page.getByText('اتبعتت الجايزة للإدارة ✓')).toBeVisible();
  expect(state.calls.find((c) => c.fn === 'member_submit_reward')?.args).toMatchObject({
    p_title: 'كارت 100',
    p_countdown: 90,
    p_points: 10,
  });
  await expect(
    page.getByRole('dialog', { name: 'جوايزي' }).getByText('مستني موافقة'),
  ).toBeVisible();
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
  expect(state.calls.some((c) => c.fn === 'ads_feed_v2')).toBe(true);
  expect(state.calls.some((c) => c.fn === 'ads_feed')).toBe(false);
});

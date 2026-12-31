import { expect, test, type Page } from '@playwright/test';
import { expectAccessible, expectNoHorizontalScroll, snap } from './helpers';
import { defaultState, mockApi, signedIn, type MockState } from './mockApi';

const HOUR = 3_600_000;
const inAWeek = () => new Date(Date.now() + 7 * 24 * HOUR).toISOString();

async function openTree(page: Page, tweak?: (s: MockState) => void) {
  const state = defaultState();
  tweak?.(state);
  await mockApi(page, state);
  await signedIn(page, state);
  await page.goto('/#/tree');
  await expect(page.getByRole('group', { name: 'أنشئ' }).getByRole('button')).toHaveText([
    /أنشئ إعلان/,
    /أنشئ كوبون/,
    /أنشئ جايزة/,
  ]);
  return state;
}

test('a member sees the three buttons, learns about each, and asks to become an advertiser', async ({
  page,
}, info) => {
  await openTree(page);
  // Rank, level and sharing moved to «⋮».
  await expect(page.getByText('📤 شارك بروفايلك')).toHaveCount(0);
  await expect(page.getByText(/مستوى 2/)).toHaveCount(0);
  await expectNoHorizontalScroll(page);
  await snap(page, info, '110-create-buttons');
  await expectAccessible(page);

  await page.getByRole('button', { name: 'الحساب' }).click();
  await expect(page.getByRole('menuitem', { name: /مستوى 2/ })).toBeVisible();
  await snap(page, info, '111-menu-rank', false);
  await expectAccessible(page);
  await page.keyboard.press('Escape');

  await page.getByRole('button', { name: 'أنشئ كوبون' }).click();
  const sheet = page.getByRole('dialog', { name: 'أنشئ كوبون' });
  await expect(sheet.getByText('إيه فكرة الكوبون؟')).toHaveCount(0);
  const more = sheet.getByRole('button', { name: 'اعرف المزيد' });
  await snap(page, info, '112-about-coupon', false);
  await more.click();
  await expect(sheet.getByText(/بيتستخدم إزاي؟/)).toBeVisible();
  await expect(sheet.getByText(/مين المتحكم؟/)).toBeVisible();
  await snap(page, info, '113-about-coupon-more', false);
  await expectAccessible(page);
  await sheet.getByRole('button', { name: 'اقفل', exact: true }).click();

  await page.getByRole('button', { name: 'أنشئ جايزة' }).click();
  const prize = page.getByRole('dialog', { name: 'أنشئ جايزة' });
  await prize.getByRole('button', { name: 'اعرف المزيد' }).click();
  await expect(prize.getByText(/وإنت بتكسب إيه؟/)).toBeVisible();
  await snap(page, info, '114-about-reward-more', false);
  await prize.getByRole('button', { name: 'اقفل', exact: true }).click();

  await page.getByRole('button', { name: 'أنشئ إعلان' }).click();
  const ad = page.getByRole('dialog', { name: 'أنشئ إعلان' });
  await ad.getByRole('button', { name: 'اعرف المزيد' }).click();
  await expect(ad.getByText(/النشر مجاني لفترة محدودة/)).toBeVisible();
  await ad.getByRole('button', { name: 'قدّم طلب معلن' }).click();
  const form = page.getByRole('dialog', { name: 'انشر إعلانك معانا' });
  await form.getByRole('button', { name: 'مطاعم' }).click();
  await form.getByRole('button', { name: 'قدّم الطلب' }).click();
  await form.getByRole('button', { name: 'تمام' }).click();
  // Asked already: no second request, a clear answer instead.
  await page.getByRole('button', { name: 'أنشئ كوبون' }).click();
  await expect(sheet.getByRole('status')).toContainText('بيتراجع');
  await expect(sheet.getByRole('button', { name: 'قدّم طلب معلن' })).toHaveCount(0);
});

test('an advertiser without the prize permission is told who opens it', async ({ page }) => {
  await openTree(page, (s) => {
    s.roles.advertiser = true;
  });
  await page.getByRole('button', { name: 'أنشئ جايزة' }).click();
  const sheet = page.getByRole('dialog', { name: 'أنشئ جايزة' });
  await expect(sheet.getByText(/كلّم الإدارة تفتحها لك/)).toBeVisible();
  await expect(sheet.getByRole('button', { name: 'قدّم طلب معلن' })).toHaveCount(0);
});

test('«اعرف المزيد» at the end of a long form scrolls to the explanation', async ({
  page,
}, info) => {
  await openTree(page, (s) => {
    s.roles.advertiser = true;
    s.roles.rewards = true;
  });
  await page.getByRole('button', { name: 'أنشئ جايزة' }).click();
  const sheet = page.getByRole('dialog', { name: 'أنشئ جايزة' });
  await sheet.getByRole('button', { name: 'اعرف المزيد' }).click();
  await expect(sheet.getByText(/إيه فكرة الجايزة؟/)).toBeInViewport({ ratio: 1 });
  await expect(sheet.getByText(/السحب بيتم إزاي؟/)).toBeInViewport({ ratio: 1 });
  await snap(page, info, '118-reward-more-in-form', false);
});

test('an advertiser edits a coupon; its words are locked while buyers wait', async ({
  page,
}, info) => {
  const base = {
    points_cost: 10,
    quantity: 5,
    remaining: 4,
    status: 'published',
    review_note: '',
    expires_at: inAWeek(),
    ad_id: null,
    governorate: '',
  };
  const state = await openTree(page, (s) => {
    s.roles.advertiser = true;
    s.couponOffers = [
      {
        ...base,
        id: 'c1',
        title: 'خصم 20%',
        description: 'على الشواحن',
        redeemed: 1,
        used: 0,
        locked: true,
      },
      {
        ...base,
        id: 'c2',
        title: 'مشروب هدية',
        description: '',
        redeemed: 0,
        used: 0,
        locked: false,
      },
    ];
  });
  await snap(page, info, '115-advertiser-page');
  await page.getByRole('button', { name: 'الحساب' }).click();
  await page.getByRole('menuitem', { name: 'كوبوناتي (معلن)' }).click();
  const list = page.getByRole('dialog', { name: 'كوبوناتي (معلن)' });
  await snap(page, info, '116-my-coupons', false);
  const row = (title: string) => list.getByRole('listitem').filter({ hasText: title });
  await row('خصم 20%').getByRole('button', { name: 'تعديل' }).click();
  const form = page.getByRole('dialog', { name: 'تعديل الكوبون' });
  await expect(form.getByLabel('عنوان الكوبون')).toHaveValue('خصم 20%');
  await expect(form.getByLabel('عنوان الكوبون')).toBeDisabled();
  await expect(form.getByLabel('التفاصيل والشروط')).toBeDisabled();
  await snap(page, info, '117-edit-coupon-locked', false);
  await expectAccessible(page);
  await form.getByLabel('العدد المتاح').fill('30');
  await form.getByRole('button', { name: 'احفظ التعديل' }).click();
  await expect(page.getByText('اتحفظ التعديل ✓')).toBeVisible();
  expect(state.calls.find((c) => c.fn === 'advertiser_edit_coupon')?.args).toMatchObject({
    p_id: 'c1',
    p_title: 'خصم 20%',
    p_description: 'على الشواحن',
    p_quantity: 30,
  });

  await row('مشروب هدية').getByRole('button', { name: 'تعديل' }).click();
  await form.getByLabel('عنوان الكوبون').fill('مشروبين هدية');
  await form.getByRole('button', { name: 'احفظ التعديل' }).click();
  await expect(row('مشروبين هدية').getByText('مستني موافقة')).toBeVisible();
});

test('an advertiser edits a live prize: it waits for the admin and keeps running', async ({
  page,
}, info) => {
  const state = await openTree(page, (s) => {
    s.roles = { advertiser: true, rewards: true, needs_approval: true };
    s.myRewards = [
      {
        id: 'r1',
        title: 'كارت 100',
        description: 'فكة',
        points: 10,
        min: 20,
        winners: 1,
        countdown: 90,
        codes: 'A1',
        link: '',
        email: '',
        ad_id: null,
        reward_id: 'rw1',
        locked: true,
        status: 'approved',
        review_note: '',
        created_at: new Date().toISOString(),
      },
    ];
  });
  await page.getByRole('button', { name: 'الحساب' }).click();
  await page.getByRole('menuitem', { name: 'جوايزي' }).click();
  const list = page.getByRole('dialog', { name: 'جوايزي' });
  await list.getByRole('button', { name: 'تعديل' }).click();
  const form = page.getByRole('dialog', { name: 'تعديل الجايزة' });
  await expect(form.getByLabel('اسم الجايزة')).toBeDisabled();
  await expect(form.getByLabel('ساعات')).toHaveValue('1');
  await expect(form.getByText(/هتفضل شغالة زي ما هي/)).toBeVisible();
  await snap(page, info, '118-edit-reward', false);
  await expectAccessible(page);
  await form.getByLabel('عدد الفايزين', { exact: true }).fill('2');
  await form.getByRole('button', { name: 'احفظ التعديل' }).click();
  await expect(page.getByText('اتبعت التعديل للإدارة ✓')).toBeVisible();
  await expect(list.getByText('تعديل مستني موافقة')).toBeVisible();
  expect(state.calls.find((c) => c.fn === 'member_edit_reward_v2')?.args).toMatchObject({
    p_id: 'r1',
    p_winners: 2,
    // Its codes stay until the owner changes them.
    p_codes: 'A1',
    p_countdown: 90,
  });
});

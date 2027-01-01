import { expect, test } from '@playwright/test';
import { expectAccessible, snap } from './helpers';
import { adminSignedIn, mockAdmin } from './mockAdmin';
import { defaultState, mockApi, signedIn } from './mockApi';

test('«تحقيق الربح»: qualify, turn points into money, see it locked for 28 days', async ({
  page,
}, info) => {
  const state = defaultState();
  await mockApi(page, state);
  await signedIn(page, state);
  // «شجرتي» no longer has the card: it is a tab of «الميزانية».
  await page.goto('/#/tree');
  await expect(page.getByRole('heading', { name: 'منى علي' })).toBeVisible();
  await expect(page.getByRole('link', { name: /تحقيق الربح/ })).toHaveCount(0);
  await page.goto('/#/budget');
  await page.getByRole('tab', { name: 'أرباحي' }).click();
  await expect(page).toHaveURL(/#\/budget\?tab=wallet$/);
  await expect(page.getByText('مؤهل ✓')).toBeVisible();
  await expect(page.getByText('20,000 نقطة = 200 ج')).toBeVisible();
  await snap(page, info, '79-wallet');
  await expectAccessible(page);

  await page.getByRole('button', { name: 'حوّل', exact: true }).click();
  const confirm = page.getByRole('dialog', { name: 'تحوّل لـ 200 ج؟' });
  await expect(confirm).toContainText('بعد 28 يوم');
  await confirm.getByRole('button', { name: 'حوّل' }).click();
  await expect.poll(() => state.calls.some((c) => c.fn === 'wallet_convert')).toBe(true);
  await expect(page.getByText(/^300\s*ج$/)).toBeVisible();
  await expect(page.getByText('فلوس هتتفك للسحب')).toBeVisible();
  await expect(page.getByText('حوّلت 20,000 نقطة')).toBeVisible();
});

test('withdraw: Vodafone Cash, the full name and a confirmation the first time, then waiting', async ({
  page,
}, info) => {
  const state = defaultState();
  await mockApi(page, state);
  await signedIn(page, state);
  await page.goto('/#/wallet');
  await page.getByRole('button', { name: '💸 اسحب فلوسك' }).click();
  const sheet = page.getByRole('dialog', { name: 'اسحب فلوسك' });
  await expect(sheet).toContainText('هتسحب 100 ج');
  await expect(sheet.getByRole('radio', { name: /فودافون كاش/ })).toHaveAttribute(
    'aria-checked',
    'true',
  );
  await sheet.getByLabel('رقم فودافون كاش').fill('01012345678');
  await sheet.getByLabel('الاسم الرباعي').fill('منى علي محمد حسن');
  await expect(sheet.getByLabel(/الرقم القومي/)).toHaveCount(0);
  await snap(page, info, '80-withdraw', false);
  await expectAccessible(page);
  const submit = sheet.getByRole('button', { name: 'اطلب سحب 100 ج' });
  await expect(submit).toBeDisabled();
  await sheet.getByLabel(/أقر إن رقم المحفظة ده مسجّل باسمي/).check();
  await submit.click();
  await expect(sheet).toBeHidden();
  expect(state.calls.findLast((c) => c.fn === 'wallet_withdraw')?.args).toMatchObject({
    p_method: 'vodafone',
    p_account: '01012345678',
    p_full_name: 'منى علي محمد حسن',
    p_confirm: true,
  });
  await expect(page.getByRole('button', { name: '⏳ طلبك بيتراجع' })).toBeDisabled();
});

test('the short conditions open the full ones; old addresses open the right tab', async ({
  page,
}) => {
  const state = defaultState();
  await mockApi(page, state);
  await signedIn(page, state);
  await page.goto('/#/wallet');
  await expect(page).toHaveURL(/#\/budget\?tab=wallet$/);
  await page.getByRole('button', { name: /شروط تحقيق الربح/ }).click();
  await expect(page.getByRole('tab', { name: 'الميزانية' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(page.getByRole('progressbar', { name: 'نقاط من نشاطك' })).toBeVisible();
  await page.goto('/#/level');
  await expect(page.getByRole('heading', { name: 'مستوى 2 · نشيط' })).toBeVisible();
});

test('before the admin opens it: the progress shows, converting waits', async ({ page }) => {
  const state = defaultState();
  state.wallet.enabled = false;
  await mockApi(page, state);
  await signedIn(page, state);
  await page.goto('/#/wallet');
  await expect(page.getByText(/تحقيق الربح هيتفتح قريب/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'حوّل', exact: true })).toBeDisabled();
  await expect(page.getByRole('button', { name: '💸 اسحب فلوسك' })).toBeDisabled();
});

test('admin «تحقيق الربح»: the month, the rules, and paying a request', async ({ page }, info) => {
  await mockApi(page);
  const state = await mockAdmin(page);
  await adminSignedIn(page);
  await page.goto('/#/admin/monetize');
  await expect(page.getByRole('heading', { name: 'طلبات السحب (1 مستني)' })).toBeVisible();
  await expect(page.getByText('وصل للحد اليومي 9 يوم')).toBeVisible();
  await expect(page.getByText(/نفس حساب الدفع/)).toBeVisible();
  await expect(page.getByText(/رقم الدفع اتغيّر عن آخر مرة اتصرفله/).first()).toBeVisible();
  await snap(page, info, '85-admin-monetize');
  await expectAccessible(page);

  await page.getByRole('button', { name: /كريم سامي عبد الله حسن/ }).click();
  const sheet = page.getByRole('dialog', { name: 'تحويل 200 ج' });
  await expect(sheet).toContainText('اتأكد إن الاسم اللي بيظهر');
  await expect(sheet).not.toContainText('الرقم القومي');
  await expect(sheet).toContainText('01012345678');
  await sheet.getByRole('button', { name: '✅ اتحوّلت' }).click();
  await expect
    .poll(() => state.calls.find((c) => c.path.endsWith('admin_decide_payout'))?.body)
    .toMatchObject({ p_id: 'po-1', p_paid: true });
});

const inDays = (d: number) =>
  new Date(Date.now() + d * 86_400_000).toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' });

test('a round of hours: reached, the days left, what is missing, and the hours from before', async ({
  page,
}, info) => {
  const state = defaultState();
  const round = (over: object) => ({
    n: 1,
    met: true,
    until: inDays(40),
    days_left: 40,
    expired: false,
    kept_until: null,
    ...over,
  });
  const show = async (extra: Record<string, unknown>) => {
    state.wallet.extra = extra;
    await page.reload();
  };
  state.wallet.extra = { round: round({ kept_until: inDays(40) }) };
  await mockApi(page, state);
  await signedIn(page, state);
  await page.goto('/#/wallet');
  await expect(page.getByText(/^✓ كمّلت الساعات، حوّل نقاطك لحد/)).toBeVisible();
  await show({ round: round({ until: inDays(7), days_left: 7 }) });
  await expect(page.getByText('⏳ باقي 7 أيام على التحويل')).toBeVisible();
  await snap(page, info, '79b-wallet-deadline');
  await expectAccessible(page);
  await show({ round: round({ days_left: 5 }), points: 9_960, eligible: false });
  await expect(page.getByText('⏳ باقي 5 أيام، وناقصك 40 نقطة')).toBeVisible();
  await show({ round: round({ days_left: 0 }) });
  await expect(page.getByText('⏳ النهارده آخر يوم، حوّل دلوقتي')).toBeVisible();
  await show({
    round: round({ met: false, until: null, days_left: null, expired: true }),
    eligible: false,
  });
  await expect(page.getByText('ساعاتك رجعت تتحسب من آخر ٣٠ يوم')).toBeVisible();

  await show({ round: round({ n: 2, kept_until: inDays(40) }) });
  await page.getByRole('button', { name: /شروط تحقيق الربح/ }).click();
  await expect(page.getByText('✓ 50 من 50 ساعة')).toBeVisible();
  await expect(page.getByText(/ساعاتك القديمة محفوظة لك في الشرط الأول والتاني/)).toBeVisible();
  await snap(page, info, '79c-wallet-conditions');
  await expectAccessible(page);
});

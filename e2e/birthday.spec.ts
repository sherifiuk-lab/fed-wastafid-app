import { expect, test } from '@playwright/test';
import { expectAccessible, snap } from './helpers';
import { defaultState, mockApi, signedIn } from './mockApi';

test('a member sets the birthday once and then sees the daily progress and community numbers', async ({
  page,
}, info) => {
  const state = defaultState();
  await mockApi(page, state);
  await signedIn(page, state);
  await page.goto('/');
  await page.getByRole('button', { name: 'ميلادي' }).click();
  const sheet = page.getByRole('dialog', { name: 'ميلادي' });
  await expect(sheet).toContainText('مش وعد بجايزة');
  await snap(page, info, '60-birthday-setup', false);
  await expectAccessible(page);

  // Needs a real date and the consent first.
  await sheet.getByRole('button', { name: 'احفظ تاريخ ميلادي' }).click();
  await expect(sheet.getByRole('alert')).toHaveText('اختار يوم وشهر صح');
  await sheet.getByLabel('اليوم').selectOption('31');
  await sheet.getByLabel('الشهر').selectOption('4');
  await sheet.getByRole('button', { name: 'احفظ تاريخ ميلادي' }).click();
  await expect(sheet.getByRole('alert')).toHaveText('اختار يوم وشهر صح');
  await sheet.getByLabel('اليوم').selectOption('14');
  await sheet.getByLabel('الشهر').selectOption('11');
  await sheet.getByRole('button', { name: 'احفظ تاريخ ميلادي' }).click();
  await expect(sheet.getByRole('alert')).toHaveText('لازم توافق علشان نحفظ التاريخ');
  await sheet.getByRole('checkbox').check();
  await sheet.getByRole('button', { name: 'احفظ تاريخ ميلادي' }).click();

  await expect(sheet.getByRole('progressbar', { name: 'حضور النهارده' })).toBeVisible();
  expect(state.calls.find((c) => c.fn === 'set_my_birthday')?.args).toEqual({
    p_phone: '01012345678',
    p_day: 14,
    p_month: 11,
  });
  await expect(sheet).toContainText('باقي 38 يوم على ميلادك (14 نوفمبر)');
  await expect(sheet).toContainText('1,240 عضو سجّلوا تاريخ ميلادهم');
  await expect(sheet).toContainText('الأعضاء اللي ميلادهم زي ميلادك لسه قليلين');
  await expect(sheet).toContainText('أكتر تواريخ الميلاد');
  await snap(page, info, '61-birthday-progress', false);
  await expectAccessible(page);
});

test('the bar shows the minutes the server counted today', async ({ page }) => {
  const state = defaultState();
  state.birthday = { day: 14, month: 11, year: null };
  state.presence = { seconds: 540, counted: false, streak: 3 };
  await mockApi(page, state);
  await signedIn(page, state);
  await page.goto('/');
  await page.getByRole('button', { name: 'ميلادي' }).click();
  const bar = page.getByRole('progressbar', { name: 'حضور النهارده' });
  await expect(bar).toHaveAttribute('aria-valuenow', '9');
  await expect(bar).toHaveAttribute('aria-valuemax', '30');
  await expect(page.getByRole('dialog', { name: 'ميلادي' })).toContainText('كمّل 21 دقيقة كمان');
});

test('one ping carries the time for both «مستواك» and «ميلادي»', async ({ page }) => {
  const state = defaultState();
  state.birthday = { day: 14, month: 11, year: null };
  await page.clock.install();
  await mockApi(page, state);
  await signedIn(page, state);
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'ميلادي' })).toBeVisible();
  // Two minutes of use with a touch now and then.
  for (let i = 0; i < 3; i++) {
    await page.mouse.click(5, 5);
    await page.clock.runFor(45_000);
  }
  await expect
    .poll(() => state.calls.filter((c) => c.fn === 'activity_ping_v2').length)
    .toBeGreaterThan(0);
  const sent = state.calls.find((c) => c.fn === 'activity_ping_v2');
  expect(Number(sent?.args.p_app)).toBeGreaterThanOrEqual(115);
  expect(typeof sent?.args.p_device).toBe('string');
  // The old separate ping is gone, and the «ميلادي» bar got the seconds.
  expect(state.calls.some((c) => c.fn === 'presence_ping')).toBe(false);
  expect(state.presence.seconds).toBeGreaterThanOrEqual(115);
});

test('members without a birthday are not tracked', async ({ page }) => {
  const state = defaultState();
  await page.clock.install();
  await mockApi(page, state);
  await signedIn(page, state);
  await page.goto('/');
  await page.mouse.click(5, 5);
  await page.clock.runFor(330_000);
  expect(state.calls.some((c) => c.fn === 'presence_ping')).toBe(false);
});

test('week, badges, the governorate board, friends and the two switches', async ({ page }) => {
  const state = defaultState();
  state.birthday = { day: 14, month: 11, year: null };
  await mockApi(page, state);
  await signedIn(page, state);
  await page.goto('/');
  await page.getByRole('button', { name: 'ميلادي' }).click();
  const sheet = page.getByRole('dialog', { name: 'ميلادي' });
  await expect(sheet.getByRole('list', { name: 'آخر 7 أيام' }).getByRole('listitem')).toHaveCount(
    7,
  );
  await expect(sheet).toContainText('شارات الالتزام');
  await expect(sheet).toContainText('باقي 18 يوم على شارة 30 يوم');
  await expect(sheet).toContainText('الأكتر التزامًا في الجيزة الشهر ده');
  const board = sheet.getByRole('list').filter({ hasText: 'بسمة زكي' });
  await expect(board.getByRole('listitem')).toHaveCount(2);
  await expect(board.getByRole('listitem').nth(1)).toContainText('منى علي (إنت)');
  await expect(board.getByRole('listitem').nth(1)).toContainText('الجيزة');
  await sheet.getByRole('button', { name: 'مصر كلها' }).click();
  await expect(sheet).toContainText('الأكتر التزامًا في مصر الشهر ده');
  await expect(board.getByRole('listitem')).toHaveCount(3);
  await expect(board.getByRole('listitem').first()).toContainText('كريم سامي');
  await expect(board.getByRole('listitem').first()).toContainText('أسوان');
  expect(
    state.calls.find((c) => c.fn === 'presence_leaderboard_v2' && c.args.p_scope === 'country'),
  ).toBeTruthy();
  await expect(sheet).toContainText('كريم سامي');
  await expect(sheet).toContainText('بعد 2 يوم (9 ديسمبر)');
  await expectAccessible(page);

  await sheet.getByLabel('خلّي أصحاب شجرتي يشوفوا يوم وشهر ميلادي').check();
  await expect.poll(() => state.birthdayPrefs.share).toBe(true);
  await sheet.getByLabel('ذكّرني آخر اليوم لو اليوم ما اتحسبش').check();
  await expect.poll(() => state.birthdayPrefs.reminder).toBe(true);
});

test('the button and the tracking disappear while the admin has it switched off', async ({
  page,
}) => {
  const state = defaultState();
  state.birthday = { day: 14, month: 11, year: null };
  state.birthdayEnabled = false;
  await page.clock.install();
  await mockApi(page, state);
  await signedIn(page, state);
  await page.goto('/');
  await expect(page.getByText('فيد واستفيد').first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'ميلادي' })).toHaveCount(0);
  await page.mouse.click(5, 5);
  await page.clock.runFor(330_000);
  expect(state.calls.some((c) => c.fn === 'presence_ping')).toBe(false);
});

test('Home invites a member without a birthday once, and can be dismissed for good', async ({
  page,
}) => {
  const state = defaultState();
  await mockApi(page, state);
  await signedIn(page, state);
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'جديد: ميلادي' })).toBeVisible();
  await page.getByRole('button', { name: 'سجّل', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'ميلادي' })).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'مش دلوقتي' }).click();
  await expect(page.getByRole('heading', { name: 'جديد: ميلادي' })).toBeHidden();
  await page.reload();
  await expect(page.getByRole('button', { name: 'ميلادي' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'جديد: ميلادي' })).toBeHidden();
});

test('no invitation once the birthday is saved', async ({ page }) => {
  const state = defaultState();
  state.birthday = { day: 14, month: 11, year: null };
  await mockApi(page, state);
  await signedIn(page, state);
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'ميلادي' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'جديد: ميلادي' })).toBeHidden();
});

test('birthday week countdown, challenge, freeze, wish and the cake switch', async ({ page }) => {
  const state = defaultState();
  state.birthday = { day: 14, month: 11, year: null };
  state.birthdayDaysLeft = 3;
  await mockApi(page, state);
  await signedIn(page, state);
  await page.goto('/');
  await page.getByRole('button', { name: 'ميلادي' }).click();
  const sheet = page.getByRole('dialog', { name: 'ميلادي' });
  await expect(sheet).toContainText('باقي 3 يوم على ميلادك');
  await expect(sheet.getByRole('progressbar', { name: 'تحدّي الشهر' })).toHaveAttribute(
    'aria-valuenow',
    '8',
  );
  await expect(sheet).toContainText('8 من 20 يوم');
  await expect(sheet).toContainText('حماية السلسلة متاحة الشهر ده');
  await expect(sheet.getByText('يوم محمي')).toHaveCount(1);
  await expect(sheet.getByText('عيد ميلاده النهارده')).toHaveCount(1);
  await expectAccessible(page);

  await sheet.getByLabel('نفسك في إيه السنة دي؟').fill('موبايل جديد');
  await sheet.getByRole('button', { name: 'احفظ الأمنية' }).click();
  await expect.poll(() => state.wish).toBe('موبايل جديد');
  await sheet.getByLabel('اظهر كيكة جنب اسمي يوم ميلادي').check();
  await expect.poll(() => state.badge).toBe(true);
});

test('on the birthday: the card to share, and the members born today', async ({ page }) => {
  const state = defaultState();
  state.birthday = { day: 7, month: 12, year: null };
  state.birthdayDaysLeft = 0;
  state.bornToday = 14;
  await mockApi(page, state);
  await signedIn(page, state);
  await page.goto('/');
  await page.getByRole('button', { name: 'ميلادي' }).click();
  const sheet = page.getByRole('dialog', { name: 'ميلادي' });
  await expect(sheet).toContainText('النهارده عيد ميلادك');
  await expect(sheet).toContainText('إنت و13 عضو بتحتفلوا النهارده');
  const download = page.waitForEvent('download');
  await sheet.getByRole('button', { name: 'بطاقة ميلادي' }).click();
  expect((await download).suggestedFilename()).toBe('birthday-card.png');
});

test('anyone can cheer the members born today, once', async ({ page }) => {
  const state = defaultState();
  state.birthday = { day: 14, month: 11, year: null };
  state.bornToday = 14;
  await mockApi(page, state);
  await signedIn(page, state);
  await page.goto('/');
  await page.getByRole('button', { name: 'ميلادي' }).click();
  const sheet = page.getByRole('dialog', { name: 'ميلادي' });
  await expect(sheet).toContainText('14 عضو بيحتفلوا بعيد ميلادهم النهارده');
  await sheet.getByRole('button', { name: 'قول كل سنة وإنتو طيبين' }).click();
  await expect(sheet.getByRole('button', { name: 'قلتها النهارده ✓' })).toBeDisabled();
  await expect(sheet).toContainText('6 عضو قالوا لهم كل سنة وإنتو طيبين');
  expect(state.calls.some((c) => c.fn === 'cheer_birthdays')).toBe(true);
});

test('the points pill opens «نقاطي»: totals, sources and the history by day', async ({
  page,
}, info) => {
  const state = defaultState();
  await mockApi(page, state);
  await signedIn(page, state);
  await page.goto('/');
  await page.getByRole('link', { name: '12 نقطة' }).click();
  await expect(page).toHaveURL(/#\/points$/);
  await expect(page.getByText('كسبت الشهر ده')).toBeVisible();
  await expect(page.getByText('نقاطك جت منين الشهر ده')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'النهارده' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'امبارح' })).toBeVisible();
  await expect(page.getByText('حد سجّل من رابطك').first()).toBeVisible();
  await expect(page.getByText('حركة تانية').first()).toBeVisible();
  // The balance counts up, then stays.
  await expect(page.locator('main .text-4xl')).toHaveText('12');
  await snap(page, info, '70-points');
  await expectAccessible(page);
  await page.getByRole('button', { name: 'اعرض أقدم' }).click();
  await expect(page.getByText('رصيدك قبل ما نبدأ نسجّل: 7 نقطة')).toBeVisible();
  expect(state.calls.some((c) => c.fn === 'my_points_ledger' && c.args.p_before === 16)).toBe(true);
});

test('the points pill glows and shows the change when the balance moves', async ({ page }) => {
  const state = defaultState();
  await mockApi(page, state);
  await signedIn(page, state);
  await page.goto('/');
  await page.getByRole('button', { name: 'ميلادي' }).click();
  const sheet = page.getByRole('dialog', { name: 'ميلادي' });
  await sheet.getByLabel('اليوم').selectOption('14');
  await sheet.getByLabel('الشهر').selectOption('11');
  await sheet.getByRole('checkbox').check();
  await sheet.getByRole('button', { name: 'احفظ تاريخ ميلادي' }).click();
  await expect(page.locator('.fw-bump')).toHaveText('+5');
  await expect(page.locator('a[href="#/points"]')).toHaveClass(/fw-glow/);
});

test('follow from «شجرتي»: suggestions, follow back, friends, remove and block', async ({
  page,
}, info) => {
  const state = defaultState();
  await mockApi(page, state);
  await signedIn(page, state);
  await page.goto('/#/tree');
  await expect(page.getByRole('heading', { name: 'ناس تعرفهم' })).toBeVisible();
  await page.getByRole('button', { name: 'تابع كريم سامي' }).click();
  await expect(page.getByRole('button', { name: 'متابَع ✓ كريم سامي' }).first()).toBeVisible();
  expect(state.calls.find((c) => c.fn === 'follow_member')?.args).toMatchObject({
    p_target: 'p-2',
    p_on: true,
  });
  // سعيد follows me: «تابعه برضه» in the tree list.
  await page.getByRole('button', { name: 'تابعه برضه سعيد حسن' }).first().click();
  await expect.poll(() => state.people.find((p) => p.id === 'p-1')?.following).toBe(true);
  // Every button for him follows the fresh state, not only the one tapped.
  await expect(page.getByRole('button', { name: 'تابعه برضه سعيد حسن' })).toHaveCount(0);
  await snap(page, info, '71-follows');
  await expectAccessible(page);

  await page.getByRole('button', { name: /بيتابعوني/ }).click();
  const sheet = page.getByRole('dialog', { name: 'بيتابعوني' });
  await expect(sheet.getByText('أصحاب').first()).toBeVisible();
  await sheet.getByRole('button', { name: 'حظر' }).first().click();
  await page.getByRole('dialog', { name: /تحظر/ }).getByRole('button', { name: 'حظر' }).click();
  await expect.poll(() => state.calls.some((c) => c.fn === 'block_member')).toBe(true);
});

test("open a member's page from «شجرتي», see their tree and follow from it", async ({
  page,
}, info) => {
  const state = defaultState();
  await mockApi(page, state);
  await signedIn(page, state);
  await page.goto('/#/tree');
  await page
    .getByRole('link', { name: /كريم سامي/ })
    .first()
    .click();
  await expect(page).toHaveURL(/#\/u\/p-2$/);
  await expect(page.getByRole('heading', { name: 'كريم سامي', exact: true })).toBeVisible();
  await page.getByRole('tab', { name: '🌳 شجرته' }).click();
  await expect(page.getByRole('heading', { name: 'شجرة كريم سامي' })).toBeVisible();
  await expect(page.getByText('منى علي (إنت)')).toBeVisible();
  // Follow him from the header, and someone in his tree from the list.
  await page.getByRole('button', { name: 'تابع كريم سامي' }).click();
  await expect.poll(() => state.people.find((p) => p.id === 'p-2')?.following).toBe(true);
  await expect(page.getByRole('button', { name: 'متابَع ✓ كريم سامي' })).toBeVisible();
  await snap(page, info, '72-member-page');
  await expectAccessible(page);
  // A name in his tree opens that member's page.
  await page.getByRole('link', { name: /سعيد حسن/ }).click();
  await expect(page).toHaveURL(/#\/u\/p-1$/);
  await expect(page.getByText('بيتابعك').first()).toBeVisible();
});

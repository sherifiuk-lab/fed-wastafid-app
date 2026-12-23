import { expect, test } from '@playwright/test';
import { expectAccessible, snap } from './helpers';
import { defaultState, mockApi, signedIn } from './mockApi';

test('after signing up: «تابع ناس تعرفهم» with the inviter and «تابع الكل»', async ({
  page,
}, info) => {
  const state = defaultState();
  await page.clock.install();
  await mockApi(page, state);
  await page.goto('/?r=gqq2xa&n=سارة&v=2');
  const sheet = page.getByRole('dialog');
  await sheet.getByLabel('اسمك').fill('أحمد علي');
  await sheet.getByLabel('رقم الموبايل').fill('01198765432');
  await sheet.getByLabel('المحافظة').selectOption('الجيزة');
  await sheet.getByLabel('اختار كود سري (4 أرقام)').fill('2468');
  await sheet.getByLabel('اكتب الكود تاني').fill('2468');
  await sheet.getByRole('button', { name: /اعمل الحساب/ }).click();
  // The photo gate comes first; the follow sheet waits for it.
  const gate = page.getByRole('dialog', { name: 'كمّل بياناتك' });
  await expect(gate).toBeVisible();
  await expect(page.getByRole('dialog', { name: /أهلاً يا أحمد/ })).toHaveCount(0);
  await page.clock.runFor(121_000);
  await gate.getByRole('button', { name: 'كمّل من غير صورة' }).click();

  const follow = page.getByRole('dialog', { name: 'أهلاً يا أحمد! 👋' });
  await expect(follow).toBeVisible();
  await expect(follow).toContainText('سارة');
  await expect(follow).toContainText('انتوا أصحاب دلوقتي ✓');
  await expect(follow).toContainText('في جهات اتصالك');
  await snap(page, info, '73-onboarding-follow', false);
  await expectAccessible(page);
  await follow.getByRole('button', { name: /تابع الكل \(2\)/ }).click();
  await expect(follow).toBeHidden();
  expect(state.calls.find((c) => c.fn === 'follow_many')?.args).toMatchObject({
    p_targets: ['p-1', 'p-2'],
  });
});

test('«شارك بروفايلك» shows my white profile card', async ({ page }, info) => {
  const state = defaultState();
  await mockApi(page, state);
  await signedIn(page, state);
  await page.goto('/#/tree');
  await page.getByRole('button', { name: 'الحساب' }).click();
  await page.getByRole('menuitem', { name: '📤 شارك بروفايلك' }).click();
  const sheet = page.getByRole('dialog', { name: 'شارك بروفايلك' });
  await expect(sheet.getByRole('heading', { name: 'منى علي' })).toBeVisible();
  await expect(sheet).toContainText('أول ١٠ متابعين');
  await expect(sheet).toContainText('تابعني 👋');
  await expect(sheet.getByRole('button', { name: /واتساب/ })).toBeVisible();
  await expect(sheet.getByRole('button', { name: /احفظ صورة/ })).toBeVisible();
  await snap(page, info, '74-share-profile', false);
  await expectAccessible(page);
  const download = page.waitForEvent('download');
  await sheet.getByRole('button', { name: /احفظ صورة/ }).click();
  expect((await download).suggestedFilename()).toBe('profile.png');
});

test('a shared profile opened before signing in: «سجّل وتابع» follows after joining', async ({
  page,
}, info) => {
  const state = defaultState();
  await mockApi(page, state);
  await page.goto('/#/u/p-3');
  // The sign-up sheet opens on first launch; close it to see the profile.
  await page.getByRole('dialog').getByRole('button', { name: 'اقفل' }).click();
  await expect(page.getByRole('heading', { name: 'هالة محمود' })).toBeVisible();
  await expect(page.getByText('٥٠ متابع')).toBeVisible();
  await snap(page, info, '75-visitor-profile', false);
  await page.getByRole('button', { name: 'سجّل وتابع هالة' }).click();
  const sheet = page.getByRole('dialog', { name: 'أهلاً بيك في فيد واستفيد' });
  await sheet.getByLabel('اسمك').fill('أحمد علي');
  await sheet.getByLabel('رقم الموبايل').fill('01198765432');
  await sheet.getByLabel('المحافظة').selectOption('الجيزة');
  await sheet.getByLabel('اختار كود سري (4 أرقام)').fill('2468');
  await sheet.getByLabel('اكتب الكود تاني').fill('2468');
  await sheet.getByRole('button', { name: /اعمل الحساب/ }).click();
  await expect
    .poll(() => state.calls.find((c) => c.fn === 'follow_member')?.args)
    .toMatchObject({ p_target: 'p-3', p_on: true });
});

test('«تابعهم برضه» from the reminder, and the «الأكثر متابعة» board', async ({ page }, info) => {
  const state = defaultState();
  state.people.push({
    id: 'p-4',
    name: 'نادية فؤاد',
    avatar: '',
    governorate: 'الجيزة',
    following: false,
    follows_me: true,
  });
  await mockApi(page, state);
  await signedIn(page, state);
  await page.goto('/#/follow-back');
  await expect(page.getByText('2 بيتابعوك ولسه مابتتابعهمش')).toBeVisible();
  await snap(page, info, '76-follow-back');
  await expectAccessible(page);
  await page.getByRole('button', { name: 'تابع الكل برضه (2)' }).click();
  await expect(page.getByText('كله تمام!')).toBeVisible();
  expect(state.calls.find((c) => c.fn === 'follow_many')?.args).toMatchObject({
    p_targets: ['p-1', 'p-4'],
  });

  await page.goto('/#/tree');
  await page.getByRole('link', { name: '🏆 الأكثر متابعة' }).click();
  await expect(page.getByRole('tab', { name: '🏆 الأكثر متابعة' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(page.getByText('#7')).toBeVisible();
  await expect(page.getByText('+38')).toBeVisible();
  await expect(page.getByText('فاضل 1 متابع للشارة الجاية')).toBeVisible();
  await snap(page, info, '77-follow-board');
  await expectAccessible(page);
  await page.getByRole('tab', { name: 'كل مصر' }).click();
  await expect
    .poll(() =>
      state.calls.some((c) => c.fn === 'follow_leaderboard' && c.args.p_scope === 'country'),
    )
    .toBe(true);
});

test('the green «online» dot on photos and «أونلاين دلوقتي» on the member page', async ({
  page,
}, info) => {
  const state = defaultState();
  state.onlineIds = ['p-3'];
  await page.clock.install();
  await mockApi(page, state);
  await signedIn(page, state);
  await page.goto('/#/u/p-3');
  // No dot until the one time ping says who is online.
  await expect(page.getByText('أونلاين دلوقتي')).toHaveCount(0);
  // Two minutes of use (a touch now and then) sends the one time ping.
  for (let i = 0; i < 3; i++) {
    await page.mouse.click(5, 300);
    await page.clock.runFor(50_000);
  }
  await expect(page.getByText('أونلاين دلوقتي')).toBeVisible();
  await expect(page.locator('[data-online-dot]').first()).toBeVisible();
  await snap(page, info, '86-online-dot');
  await expectAccessible(page);
});

test('«أظهر إني أونلاين» in «تعديل البروفايل» is saved at once', async ({ page }) => {
  const state = defaultState();
  await mockApi(page, state);
  await signedIn(page, state);
  await page.goto('/#/tree');
  await page.getByRole('button', { name: 'الحساب' }).click();
  await page.getByRole('menu').getByRole('menuitem', { name: 'تعديل البروفايل' }).click();
  const sheet = page.getByRole('dialog', { name: 'تعديل البروفايل' });
  const toggle = sheet.getByRole('switch', { name: /أظهر إني أونلاين/ });
  await expect(toggle).toBeChecked();
  await toggle.uncheck();
  await expect.poll(() => state.showOnline).toBe(false);
  expect(state.calls.find((c) => c.fn === 'set_show_online')?.args).toEqual({
    p_phone: state.member.phone,
    p_on: false,
  });
});

test('«شجرتي» never scrolls sideways to a white page, however long the suggestions list', async ({
  page,
}) => {
  const state = defaultState();
  const first = state.people[0];
  state.people = Array.from({ length: 30 }, (_, i) => ({
    ...first,
    id: `s-${String(i)}`,
    name: `عضو ${String(i)}`,
    following: false,
    badge: 'sprout',
  }));
  await mockApi(page, state);
  await signedIn(page, state);
  await page.goto('/#/tree');
  await expect(page.getByText('عضو 29', { exact: true })).toBeAttached();
  const sideways = await page.evaluate(() => {
    window.scrollTo(-5000, 0);
    const d = document.documentElement;
    return { extra: d.scrollWidth - d.clientWidth, x: window.scrollX };
  });
  expect(sideways).toEqual({ extra: 0, x: 0 });
});

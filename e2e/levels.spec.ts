import { expect, test } from '@playwright/test';
import { expectAccessible, snap } from './helpers';
import { adminSignedIn, mockAdmin } from './mockAdmin';
import { defaultState, mockApi, signedIn } from './mockApi';

test('«مستواك»: the line in the «⋮» menu of «شجرتي» and the level tab', async ({ page }, info) => {
  const state = defaultState();
  await mockApi(page, state);
  await signedIn(page, state);
  await page.goto('/#/tree');
  await page.getByRole('button', { name: 'الحساب' }).click();
  const card = page.getByRole('menuitem', { name: /مستوى 2 · نشيط/ });
  await expect(card).toBeVisible();
  await card.click();
  await expect(page).toHaveURL(/#\/budget\?tab=level$/);
  await expect(page.getByRole('tab', { name: 'مستواك' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('heading', { name: 'مستوى 2 · نشيط' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'للوصول لـ 🔥 متفاعل' })).toBeVisible();
  await expect(page.getByRole('progressbar', { name: 'المتابعين' })).toHaveAttribute(
    'aria-valuenow',
    '45',
  );
  await expect(page.getByRole('progressbar', { name: 'فتح التطبيق' })).toBeVisible();
  await expect(page.getByRole('progressbar', { name: 'مشاهدة الإعلانات' })).toBeVisible();
  await expect(page.getByRole('list', { name: 'آخر ٧ أيام' }).getByRole('listitem')).toHaveCount(7);
  await expect(page.getByText('إنت هنا')).toBeVisible();
  await snap(page, info, '78-level');
  await expectAccessible(page);
  await page.getByText('إزاي بنحسب وقتك؟').click();
  await expect(page.getByText('دقيقة الإعلان بتتحسب مرتين في ساعات المستوى.')).toBeVisible();
});

test('counted time shows hours:minutes:seconds and ticks on screen while used', async ({
  page,
}) => {
  const state = defaultState();
  await mockApi(page, state);
  await signedIn(page, state);
  await page.goto('/#/level');
  const total = page.locator('dd bdi').first();
  await expect(total).toHaveText(/^\d+:\d\d:\d\d$/);
  const before = await total.textContent();
  await page.keyboard.press('Shift');
  await expect(total).not.toHaveText(before ?? '', { timeout: 5000 });
});

test('the app sends the time really used, and stops when the screen is left alone', async ({
  page,
}) => {
  const state = defaultState();
  await page.clock.install();
  await mockApi(page, state);
  await signedIn(page, state);
  await page.goto('/#/tree');
  await expect(page.getByRole('heading', { name: 'منى علي' })).toBeVisible();
  await page.mouse.click(5, 300);
  await page.clock.runFor(125_000);
  await expect.poll(() => state.calls.filter((c) => c.fn === 'activity_ping_v2').length).toBe(1);
  const ping = state.calls.find((c) => c.fn === 'activity_ping_v2');
  expect(ping?.args.p_phone).toBe(state.member.phone);
  expect(String(ping?.args.p_device)).toMatch(/^[A-Za-z0-9-]{8,64}$/);
  expect(Number(ping?.args.p_app)).toBeGreaterThanOrEqual(115);
  // Two more minutes with no touch: nothing more counts, so nothing is sent.
  await page.clock.runFor(130_000);
  expect(state.calls.filter((c) => c.fn === 'activity_ping_v2')).toHaveLength(1);
});

test('time on another phone the same week is not counted, and the page says so', async ({
  page,
}) => {
  const state = defaultState();
  state.levelBlocked = 'other_device';
  await page.clock.install();
  await mockApi(page, state);
  await signedIn(page, state);
  await page.goto('/#/level');
  await expect(page.getByRole('heading', { name: 'مستوى 2 · نشيط' })).toBeVisible();
  await page.mouse.click(5, 300);
  await page.clock.runFor(125_000);
  // (On iPhone the install tip opens after 2 minutes, so look for the text itself.)
  await expect(page.getByText(/بيتحسب على موبايل تاني/)).toBeVisible();
});

test('admin «المستويات»: caps, the ladder, the busiest members and freeing a device', async ({
  page,
}, info) => {
  await mockApi(page);
  const state = await mockAdmin(page);
  await adminSignedIn(page);
  await page.goto('/#/admin/levels');
  await expect(page.getByText('نشيطين النهارده')).toBeVisible();
  await expect(page.getByText('وصل للحد 9 يوم')).toBeVisible();
  await snap(page, info, '84-admin-levels');
  await expectAccessible(page);

  await page.getByLabel('حد التطبيق في اليوم (دقيقة)').fill('180');
  await page.getByRole('button', { name: 'احفظ الإعدادات' }).click();
  await expect
    .poll(() => state.calls.find((c) => c.path.endsWith('admin_level_settings'))?.body)
    .toMatchObject({ p_enabled: true, p_app_cap_minutes: 180, p_ad_cap_minutes: 120 });

  await page.getByRole('button', { name: /مستوى 3 · متفاعل/ }).click();
  const sheet = page.getByRole('dialog', { name: 'مستوى 3' });
  await sheet.getByLabel('ساعات (آخر ٣٠ يوم)').fill('20');
  await sheet.getByRole('button', { name: 'احفظ المستوى' }).click();
  await expect
    .poll(() => state.calls.find((c) => c.path.endsWith('admin_save_level'))?.body)
    .toMatchObject({ p_level: 3, p_name: 'متفاعل', p_min_hours: 20, p_min_followers: 20 });

  await page
    .getByRole('listitem')
    .filter({ hasText: 'كريم' })
    .getByRole('button', { name: 'فك الموبايل' })
    .click();
  await page
    .getByRole('dialog', { name: /تفك موبايل كريم/ })
    .getByRole('button', { name: 'فك الموبايل' })
    .click();
  await expect
    .poll(() => state.calls.find((c) => c.path.endsWith('admin_reset_level_device'))?.body)
    .toMatchObject({ p_phone: '01010000003' });
});

test('admin: members on two devices are on top of «المستويات» and leave once freed', async ({
  page,
}, info) => {
  await mockApi(page);
  const state = await mockAdmin(page);
  await adminSignedIn(page);
  await page.goto('/#/admin/levels');
  const alert = page.getByRole('region', { name: /1 بيستخدموا جهازين ووقتهم واقف/ });
  await expect(alert).toContainText('هدى سمير');
  await expect(alert).toContainText('المربوط: الموقع · التاني: التطبيق');
  await expect(page.getByRole('link', { name: /المستويات 1/ })).toBeVisible();
  await page.getByText('1 بيستخدموا جهازين ووقتهم لسه بيتحسب').click();
  await expect(page.getByText('المربوط: التطبيق · التاني: برنامج الموقع')).toBeVisible();
  await snap(page, info, '84b-admin-two-devices');
  await expectAccessible(page);
  await alert.getByRole('button', { name: 'فك الموبايل' }).click();
  await page
    .getByRole('dialog', { name: /تفك موبايل هدى سمير/ })
    .getByRole('button', { name: 'فك الموبايل' })
    .click();
  await expect(alert).toBeHidden();
  expect(state.calls.find((c) => c.path.endsWith('admin_reset_level_device'))?.body).toMatchObject({
    p_phone: '01010000007',
  });
});

test('admin «التطبيق والموقع»: who uses the app, the installed site and the browser', async ({
  page,
}, info) => {
  await mockApi(page);
  await mockAdmin(page);
  await adminSignedIn(page);
  await page.goto('/#/admin/devices');
  const rows = page.getByRole('main').getByRole('listitem');
  await expect(rows).toHaveCount(3);
  await expect(rows.first()).toContainText('التطبيق 1.0.9');
  await snap(page, info, '84c-admin-devices');
  await expectAccessible(page);
  await page.getByRole('button', { name: /برنامج الموقع/ }).click();
  await expect(rows).toHaveCount(1);
  await expect(rows).toContainText('سعيد حسن');
});

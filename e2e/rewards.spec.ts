import { expect, test, type Page } from '@playwright/test';
import { expectAccessible, expectNoHorizontalScroll, snap } from './helpers';
import { defaultState, mockApi, PHOTO, signedIn, type MockState } from './mockApi';

const DRAWN_ROUND = 'bbbbbbbb-0000-4000-8000-000000000003';

async function open(
  page: Page,
  path: string,
  tweak?: (s: MockState) => void,
  opts: { seen?: boolean; noPhoto?: boolean } = {},
) {
  const state = defaultState();
  if (opts.noPhoto) state.member.avatar = '';
  tweak?.(state);
  if (opts.noPhoto) await page.clock.install();
  await mockApi(page, state);
  await signedIn(page, state);
  if (opts.seen ?? true) {
    await page.addInitScript((round) => {
      localStorage.setItem(`fw_draw_seen_${round}`, '1');
    }, DRAWN_ROUND);
  }
  await page.goto(path);
  if (opts.noPhoto) {
    // The global photo gate holds the app for 120 s; let that pass, then leave it.
    await expect(page.getByRole('dialog', { name: 'كمّل بياناتك' })).toBeVisible();
    await page.clock.runFor(121_000);
    await page.getByRole('button', { name: 'كمّل من غير صورة' }).click();
    // The gate sent the member to the tree; go back to where the test wants to be.
    await page.evaluate((p) => {
      location.hash = p.replace(/^\/#/, '');
    }, path);
  }
  return state;
}

test('prizes tab shows each reward with the right action', async ({ page }, info) => {
  await open(page, '/#/rewards');
  const row = (title: string) =>
    page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: title }) });
  await expect(row('قسيمة خصم 100 جنيه').getByRole('button', { name: 'انضم للسحب' })).toBeVisible();
  await expect(row('قسيمة خصم 100 جنيه')).toContainText('برعاية متجر النور');
  await expect(row('قسيمة خصم 100 جنيه')).toContainText('4 من 10 منضم');
  await expect(row('قسيمة خصم 100 جنيه')).toContainText('نقاطك كفاية ✓');
  await expect(
    row('باقة عروض VIP شهرية').getByRole('button', { name: '✓ منضم — تابع السحب' }),
  ).toBeVisible();
  await expect(row('باقة عروض VIP شهرية')).toContainText(/● السحب بعد (09:5\d|10:00)/);
  await expect(
    row('هدية خاصة من الإدارة').getByRole('button', { name: '🏆 شوف الفايز' }),
  ).toBeVisible();
  await expect(row('هدية خاصة من الإدارة')).toContainText('2 فايزين');
  await expect(page.getByRole('heading', { name: 'سحوباتي' })).toBeVisible();
  await expect(page.getByText('🏆 كسبت')).toBeVisible();
  await expectNoHorizontalScroll(page);
  await snap(page, info, '30-prizes');
  await expectAccessible(page);
});

test('not enough points: the button says how many are missing', async ({ page }) => {
  await open(page, '/#/rewards', (s) => {
    s.member.points = 3;
  });
  await expect(page.getByRole('button', { name: 'باقي 2 نقطة' })).toBeDisabled();
});

test('joining asks first, deducts, then opens that draw', async ({ page }, info) => {
  const state = await open(page, '/#/rewards', (s) => {
    s.member.avatar = PHOTO;
  });
  await page.getByRole('button', { name: 'انضم للسحب' }).click();
  const sheet = page.getByRole('dialog', { name: 'تنضم للسحب على «قسيمة خصم 100 جنيه»؟' });
  await expect(sheet).toContainText('هيتخصم');
  await expect(sheet).toContainText('5');
  await expect(sheet).toContainText('(معاك 12)');
  await snap(page, info, '31-join-confirm', false);
  await sheet.getByRole('button', { name: 'انضم', exact: true }).click();
  await expect(page.getByText('انضميت للسحب ✓ بالتوفيق!')).toBeVisible();
  await expect(page).toHaveURL(/#\/rewards\/draw\/aaaaaaaa-0000-4000-8000-000000000001$/);
  await expect(page.getByText('✓ إنت منضم للسحب ده')).toBeVisible();
  await expect(page.getByLabel('7 نقطة')).toBeVisible();
  expect(state.calls.find((c) => c.fn === 'draw_join_v2')?.args).toMatchObject({
    p_phone: '01012345678',
    p_reward_id: 'aaaaaaaa-0000-4000-8000-000000000001',
  });
});

test('a live countdown in server time, with a pulsing chip', async ({ page }, info) => {
  await page.clock.install();
  await open(page, '/#/rewards/draw/aaaaaaaa-0000-4000-8000-000000000002');
  const timer = page.getByRole('timer', { name: 'الوقت الباقي على السحب' });
  await expect(timer).toHaveText(/^(09:5\d|10:00)$/);
  const before = await timer.textContent();
  await page.clock.runFor(5_000);
  await expect(timer).not.toHaveText(before ?? '');
  await expect(page.getByRole('img', { name: 'عجلة السحب: 10 مشترك' })).toBeVisible();
  await expectNoHorizontalScroll(page);
  await snap(page, info, '32-countdown');
  await expectAccessible(page);
});

test('a fresh result spins to each winner once, then shows the results', async ({ page }, info) => {
  await page.clock.install();
  await open(page, `/#/rewards/draw/aaaaaaaa-0000-4000-8000-000000000003`, undefined, {
    seen: false,
  });
  await expect(
    page.getByRole('heading', { name: 'جاري السحب على «هدية خاصة من الإدارة»' }),
  ).toBeVisible();
  await expect(page.getByText('2 لفات = 2 فايزين')).toBeVisible();
  await page.clock.runFor(600 + 5_700);
  await expect(page.getByRole('listitem').filter({ hasText: 'منى علي' })).toBeVisible();
  await snap(page, info, '33-reveal', false);
  await page.clock.runFor(2_200 + 5_700);
  await expect(page.getByRole('listitem').filter({ hasText: 'سعيد حسن' })).toBeVisible();
  await page.clock.runFor(2_300);
  await expect(page.getByRole('button', { name: '▶ شوف السحب تاني' })).toBeVisible();
  expect(await page.evaluate((r) => localStorage.getItem(`fw_draw_seen_${r}`), DRAWN_ROUND)).toBe(
    '1',
  );

  // Seen on this device: no automatic replay.
  await page.reload();
  await expect(page.getByRole('button', { name: '▶ شوف السحب تاني' })).toBeVisible();
  await expect(page.getByRole('heading', { name: /جاري السحب/ })).toHaveCount(0);
});

test('reduced motion shows the result straight away', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page, `/#/rewards/draw/aaaaaaaa-0000-4000-8000-000000000003`, undefined, {
    seen: false,
  });
  await expect(page.getByRole('button', { name: '▶ شوف السحب تاني' })).toBeVisible();
  await expect(page.getByRole('listitem').filter({ hasText: 'سعيد حسن' })).toBeVisible();
});

test('only the winner can download the prize: code, link and certificate', async ({
  page,
  context,
}, info) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await open(page, `/#/rewards/draw/aaaaaaaa-0000-4000-8000-000000000003`);
  const mine = page.getByRole('listitem').filter({ hasText: 'منى علي' });
  const other = page.getByRole('listitem').filter({ hasText: 'سعيد حسن' });
  await expect(mine).toContainText('(إنت!)');
  await expect(other.getByRole('button')).toHaveCount(0);
  await expect(page.getByText('010•••••222')).toBeVisible();
  await expect(page.getByText(/النتيجة ظاهرة لحد/)).toBeVisible();
  await snap(page, info, '34-results');
  await expectAccessible(page);

  await mine.getByRole('button', { name: '🎁 حمّل جايزتك' }).click();
  const sheet = page.getByRole('dialog', { name: 'مبروك يا منى!' });
  await expect(sheet.getByText('FW-7788')).toBeVisible();
  await expect(sheet.getByRole('link', { name: 'افتح رابط الجايزة' })).toHaveAttribute(
    'href',
    'https://prize.example/claim',
  );
  await sheet.getByRole('button', { name: 'انسخ الكود' }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('FW-7788');
  // Who gives the prize and how to reach them.
  await expect(sheet.getByText('للاستلام كلّم صاحب الجايزة: متجر النور')).toBeVisible();
  await expect(sheet.getByRole('link', { name: 'واتساب' })).toHaveAttribute(
    'href',
    /^https:\/\/wa\.me\/201099999999\?text=/,
  );
  await expect(sheet.getByRole('link', { name: 'إيميل' })).toHaveAttribute(
    'href',
    /^mailto:shop@example\.com/,
  );
  // The picture shows by itself, and big with a tap.
  const picture = sheet.getByRole('button', { name: 'كبّر صورة الجايزة' });
  await expect(picture.getByRole('img')).toBeVisible();
  await snap(page, info, '35-prize', false);
  await expectAccessible(page);
  await picture.click();
  const big = page.getByRole('dialog', { name: /^صورة / });
  await expect(big.getByRole('img')).toBeInViewport();
  await snap(page, info, '35-prize-big', false);
  await big.getByRole('button', { name: 'اقفل' }).click();
  const download = page.waitForEvent('download');
  await sheet.getByRole('button', { name: '⬇ احفظ الصورة' }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe('fed-wastafid-prize.png');
  const path = `e2e-artifacts/${info.project.name}/36-certificate.png`;
  await file.saveAs(path);
  await info.attach('36-certificate', { path, contentType: 'image/png' });
});

test('visitors see the rewards and are asked to sign up to join', async ({ page }) => {
  await mockApi(page);
  await page.addInitScript(() => {
    localStorage.setItem(
      'CapacitorStorage.fw_contacts_consent_v1',
      JSON.stringify({ value: 'accepted', at: Date.now() }),
    );
  });
  await page.goto('/#/rewards');
  await page
    .getByRole('dialog', { name: 'أهلاً بيك في فيد واستفيد' })
    .getByRole('button', { name: 'اقفل' })
    .click();
  await page.getByRole('button', { name: 'انضم للسحب' }).first().click();
  await expect(page.getByRole('dialog', { name: 'أهلاً بيك في فيد واستفيد' })).toBeVisible();
});

test('joining a draw without a profile photo first asks for the photo', async ({ page }) => {
  const state = await open(page, '/#/rewards', undefined, { noPhoto: true });
  await page.getByRole('button', { name: 'انضم للسحب' }).click();
  const gate = page.getByRole('dialog', { name: 'تنضم للسحب على «قسيمة خصم 100 جنيه»؟' });
  await expect(gate.getByRole('heading', { name: 'كمّل بياناتك' })).toBeVisible();
  // The area is optional; only the photo blocks.
  await expect(gate.getByLabel('المركز أو المدينة أو الحي (اختياري)')).toBeVisible();
  await expect(gate.getByRole('button', { name: 'كمّل' })).toBeDisabled();
  expect(state.calls.some((c) => c.fn === 'draw_join_v2')).toBe(false);
});

test('after adding the photo the join confirmation follows and the area is saved', async ({
  page,
}) => {
  const state = await open(page, '/#/rewards', undefined, { noPhoto: true });
  await page.getByRole('button', { name: 'انضم للسحب' }).click();
  const gate = page.getByRole('dialog', { name: 'تنضم للسحب على «قسيمة خصم 100 جنيه»؟' });
  await gate.getByLabel('المركز أو المدينة أو الحي (اختياري)').fill('أبو تيج');
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
    'base64',
  );
  await gate
    .getByLabel('صورة البروفايل', { exact: true })
    .setInputFiles({ name: 'me.png', mimeType: 'image/png', buffer: png });
  await expect(gate.getByRole('button', { name: 'كمّل' })).toBeEnabled();
  await gate.getByRole('button', { name: 'كمّل' }).click();
  await expect(gate).toContainText('هيتخصم');
  expect(state.calls.find((c) => c.fn === 'set_my_avatar_v3')).toBeTruthy();
  expect(state.calls.find((c) => c.fn === 'set_my_area')?.args).toMatchObject({
    p_area: 'أبو تيج',
  });
});

test('a prize kept for the broadcast: no joining here, only the way in while it is on', async ({
  page,
}, info) => {
  const state = await open(page, '/#/rewards', (s) => {
    s.draws[0].live_only = true;
  });
  const { title, reward_id } = state.draws[0];
  const row = page.getByRole('listitem').filter({ hasText: title });
  await expect(row.getByText('🔴 للبث بس')).toBeVisible();
  await expect(row.getByText('الانضمام هيفتح جوه البث المباشر')).toBeVisible();
  await expect(row.getByRole('button', { name: 'انضم للسحب' })).toHaveCount(0);
  await expectNoHorizontalScroll(page);
  await expectAccessible(page);
  await snap(page, info, '196-prize-live-only', false);

  await page.goto(`/#/rewards/draw/${reward_id}`);
  await expect(page.getByText('الانضمام هيفتح جوه البث المباشر')).toBeVisible();
  await expect(page.getByRole('button', { name: /^انضم للسحب/ })).toHaveCount(0);

  state.draws[0].live_id = 'live-1';
  await page.goto('/#/rewards');
  await page.reload();
  const enter = row.getByRole('button', { name: 'ادخل البث وانضم' });
  await expect(enter).toBeVisible();
  await snap(page, info, '197-prize-live-now', false);
  await enter.click();
  await expect(page).toHaveURL(/#\/live\/live-1$/);
  expect(state.calls.some((c) => c.fn.startsWith('draw_join'))).toBe(false);
});

test('a full draw takes no one else, and a long countdown shows its hours', async ({
  page,
}, info) => {
  await open(page, '/#/rewards', (s) => {
    Object.assign(s.draws[1] ?? {}, { takes: false, me_joined: false, drawAtMin: 639 });
  });
  const row = page
    .getByRole('listitem')
    .filter({ has: page.getByRole('heading', { name: 'باقة عروض VIP شهرية' }) });
  await expect(row).toContainText(/10:3\d:\d\d/);
  await row.getByRole('button', { name: 'اكتمل العدد' }).click();
  await expect(page.getByText('اكتمل العدد والانضمام اتقفل، استنى الجولة الجاية')).toBeVisible();
  await expect(page.getByRole('timer')).toHaveText(/^10:3\d:\d\d$/);
  await expect(page.getByRole('button', { name: /انضم/ })).toHaveCount(0);
  await snap(page, info, '30b-draw-full');
  await expectAccessible(page);
});

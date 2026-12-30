import { expect, test, type Page } from '@playwright/test';
import { expectAccessible, expectNoHorizontalScroll, snap } from './helpers';
import { catchWhatsApp, mockApi, signedIn, waText } from './mockApi';

const now = Date.now();
const tree = [
  {
    phone: '01200000001',
    name: 'أحمد سمير',
    addedAt: now,
    known: false,
    adminSentAt: null,
    waSentAt: null,
  },
  {
    phone: '01200000002',
    name: 'دينا فؤاد',
    addedAt: now,
    known: false,
    adminSentAt: null,
    waSentAt: null,
  },
  {
    phone: '01022222222',
    name: 'سعيد حسن',
    addedAt: now,
    known: true,
    adminSentAt: null,
    waSentAt: now,
  },
  {
    phone: '01133333333',
    name: 'هالة محمود',
    addedAt: now,
    known: false,
    adminSentAt: now,
    waSentAt: null,
  },
];

async function openHome(page: Page, opts: Parameters<typeof signedIn>[2] = {}) {
  const state = await mockApi(page);
  await signedIn(page, state, { tree, ...opts });
  await page.goto('/#/ads');
  await expect(page.locator('#ads-title')).toBeAttached();
  return state;
}

test('«إعلانات» shows the nearest reward, today and the three numbers', async ({ page }, info) => {
  await openHome(page);
  await expect(page.getByText('باقي 3 على «باقة عروض VIP شهرية»')).toBeVisible();
  await expect(page.getByText('نقاط النشر النهارده 3/20')).toBeVisible();
  // The three numbers live in «شجرتك» now; the strip of faces took their place above the ads.
  const treeBox = page.locator('#tree-section');
  await expect(treeBox.getByText('وصلوا للشجرة').locator('..')).toContainText('5');
  await expect(treeBox.getByText('فتحوا رابطك').locator('..')).toContainText('9');
  await expect(treeBox.getByText('سجّلوا منك').locator('..')).toContainText('2');
  await expect(page.locator('section').first().getByText('وصلوا للشجرة')).toHaveCount(0);
  await expect(page.getByRole('img', { name: 'خصم 30% على الشحن' })).toBeVisible();
  // Opens moved to the advertiser's own page: no counter on home.
  await expect(page.getByLabel(/عدد مرات فتح رابطك للإعلان ده/)).toHaveCount(0);
  await expectNoHorizontalScroll(page);
  await snap(page, info, '10-home');
  await expectAccessible(page);
});

test('the ad strip advances by itself and holds while touched (no pause button)', async ({
  page,
}) => {
  await page.clock.install();
  await openHome(page);
  const dot = (n: number) => page.getByRole('button', { name: `روح للإعلان ${String(n)}` });
  // The timer only starts once the strip is reported on screen (IntersectionObserver, async):
  // wait for the progress line to run before moving the fake clock.
  const progress = page.locator('.fw-ad-progress');
  const waitRunning = () => expect(progress).toHaveCSS('animation-play-state', 'running');
  await expect(page.getByRole('button', { name: /التقليب/ })).toHaveCount(0);
  await expect(dot(1)).toHaveAttribute('aria-current', 'true');
  await waitRunning();
  await page.clock.runFor(8_500);
  await expect(dot(2)).toHaveAttribute('aria-current', 'true');

  // A finger on the strip holds it; it carries on a few seconds after the finger leaves.
  const strip = page.locator('section[aria-roledescription="carousel"] > div').first();
  await strip.dispatchEvent('pointerdown');
  await expect(progress).toHaveCSS('animation-play-state', 'paused');
  await page.clock.runFor(20_000);
  await expect(dot(2)).toHaveAttribute('aria-current', 'true');
  await strip.dispatchEvent('pointerup');
  await page.clock.runFor(6_500);
  await waitRunning();
  // It carries on by itself and loops back to the first ad. The fake clock jumps ahead of the
  // browser's real smooth-scroll animation, so look every half second instead of at one instant.
  await expect(async () => {
    await page.clock.runFor(500);
    await expect(dot(1)).toHaveAttribute('aria-current', 'true', { timeout: 1_000 });
  }).toPass({ timeout: 15_000 });
});

test('pasted numbers join the tree and known ones are marked', async ({ page }) => {
  await openHome(page, { tree: [] });
  await page.getByRole('button', { name: 'الصق أرقام' }).click();
  await page
    .getByLabel('الصق الأرقام (رقم أو أكتر في كل سطر)')
    .fill('كريم 01244444444\nليلى +20 155 555 5555\n01244444444');
  await page.getByRole('dialog').getByRole('button', { name: 'ضيف' }).click();
  await expect(page.getByText('اتضاف 2 رقم لشجرتك')).toBeVisible();
  const known = page.getByRole('listitem').filter({ hasText: 'كريم' });
  await expect(known.getByText('مسجّل قبل كده')).toBeVisible();
  await expect(page.getByRole('button', { name: /^الكل/ })).toContainText('(2)');
  await expect(page.getByRole('button', { name: /^جديد/ })).toContainText('(1)');
});

test('+1 sends a new number to the admin and updates the balance', async ({ page }) => {
  const state = await openHome(page);
  await page.getByRole('button', { name: 'ابعت أحمد سمير للشجرة واكسب 1' }).click();
  await expect(page.getByText(/\+1\u2069? نقطة ✓ وصل 1 رقم للشجرة/)).toBeVisible();
  const row = page.getByRole('listitem').filter({ hasText: 'أحمد سمير' });
  await expect(row.getByText('✓ وصل للشجرة')).toBeVisible();
  await expect(page.getByLabel('13 نقطة')).toBeVisible();
  expect(state.member.points).toBe(13);
});

test('past the daily points cap the number is still sent and the member is told', async ({
  page,
}) => {
  const state = await openHome(page);
  state.contactRoom = 0;
  await page.getByRole('button', { name: 'ابعت أحمد سمير للشجرة واكسب 1' }).click();
  await expect(page.getByText(/وصل 1 رقم للشجرة ✓ النقاط وقفت عند الحد اليومي/)).toBeVisible();
  const row = page.getByRole('listitem').filter({ hasText: 'أحمد سمير' });
  await expect(row.getByText('✓ وصل للشجرة')).toBeVisible();
  expect(state.member.points).toBe(12);
});

test('selection bar has only the two actions; WhatsApp goes one chat per tap', async ({
  page,
}, info) => {
  await openHome(page);
  const opened = await catchWhatsApp(page);
  await page.getByLabel('تحديد أحمد سمير').check();
  await page.getByLabel('تحديد دينا فؤاد').check();
  const bar = page.getByRole('region', { name: 'الأرقام المحددة' });
  await expect(bar.getByRole('button')).toHaveCount(2);
  await expect(bar.getByRole('button', { name: /^ابعت للشجرة \u2066?\+2/ })).toBeVisible();
  await expect(bar.getByRole('button', { name: 'ابعت واتساب (2)' })).toBeVisible();
  await expect(bar).not.toContainText('محدد');
  await snap(page, info, '11-selection', false);

  await bar.getByRole('button', { name: 'ابعت واتساب (2)' }).click();
  await expect.poll(() => opened.length).toBe(1);
  expect(opened[0]).toContain('wa.me/201200000001');
  expect(waText(opened[0] ?? '')).toContain('🔥 *خصم 30% على الشحن*');
  expect(waText(opened[0] ?? '')).toContain(
    'https://fed.e2e.test/?r=gqq2xa&v=2&ad=11111111-1111-4111-8111-111111111111',
  );

  const queueBar = page.getByRole('region', { name: 'الأرقام المحددة' });
  await expect(queueBar).toContainText('اتبعت 1 • باقي 1');
  await queueBar.getByRole('button', { name: 'ابعت لـ دينا فؤاد' }).click();
  await expect.poll(() => opened.length).toBe(2);
  expect(opened[1]).toContain('wa.me/201200000002');
  await expect(page.getByText('خلصت الإرسال لـ 2 ✓', { exact: false })).toBeVisible();
  await expect(page.getByRole('button', { name: /^اتبعتلهم/ })).toContainText('(3)');
});

test('the message can be the invite link only, and the link can be copied', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await openHome(page);
  const opened = await catchWhatsApp(page);
  await page
    .getByLabel('رسالة واتساب هتحتوي على')
    .selectOption({ label: '🎁 رابط دعوة للتطبيق بس' });
  await page.getByRole('button', { name: 'ابعت الرسالة لـ أحمد سمير على واتساب' }).click();
  await expect.poll(() => opened.length).toBe(1);
  expect(waText(opened[0] ?? '')).toBe(
    '🎁 انضم معايا في (فيد واستفيد) للعروض والهدايا المجانية 👇\nhttps://fed.e2e.test/?r=gqq2xa&v=2',
  );
  await page.getByRole('button', { name: 'انسخ الرابط' }).click();
  await expect(page.getByText('اتنسخ رابطك ✓')).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    'https://fed.e2e.test/?r=gqq2xa&v=2',
  );
});

test('first visit asks before reading contacts', async ({ page }, info) => {
  await openHome(page, { consent: false, tree: [] });
  const sheet = page.getByRole('dialog', { name: 'نكوّن شجرتك من جهات الاتصال؟' });
  await expect(sheet).toBeVisible();
  await snap(page, info, '12-consent', false);
  await sheet.getByRole('button', { name: 'مش دلوقتي' }).click();
  await expect(sheet).toBeHidden();
  await page.reload();
  await expect(page.locator('#ads-title')).toBeAttached();
  await expect(page.getByRole('dialog')).toBeHidden();
});

test('«أونلاين» comes from the server count and the device pings once on open', async ({
  page,
}) => {
  const state = await openHome(page);
  await page.getByRole('link', { name: 'الرئيسية', exact: true }).click();
  await expect(page.getByText('7 أونلاين دلوقتي')).toBeVisible();
  expect(state.calls.filter((c) => c.fn === 'ping_online').length).toBeGreaterThanOrEqual(1);
});

test('faces above the ads: online first, then «خواطر»; a person opens their page, a خاطرة opens it', async ({
  page,
}, info) => {
  const state = await mockApi(page);
  state.homeFaces = [
    { kind: 'online', id: 'm-online-1', name: 'أحمد', avatar: '', post: null },
    { kind: 'admin', id: 'm-admin', name: 'شريف', avatar: '', post: 'p-admin' },
    { kind: 'author', id: 'm-author', name: 'كريم', avatar: '', post: 'p-author' },
    { kind: 'comment', id: 'm-comment', name: 'هبة', avatar: '', post: null },
    { kind: 'react', id: 'm-react', name: 'يوسف', avatar: '', post: null },
  ];
  await signedIn(page, state, { tree });
  await page.goto('/#/ads');
  const strip = page.getByRole('list', { name: 'ناس على فيد واستفيد دلوقتي' });
  await expect(strip.getByRole('link')).toHaveCount(5);
  await expect(strip.getByRole('link', { name: 'أحمد، أونلاين دلوقتي' })).toHaveAttribute(
    'href',
    '#/u/m-online-1',
  );
  await expect(strip.getByRole('link', { name: 'خاطرة الإدارة' })).toHaveAttribute(
    'href',
    '#/khawater/p-admin',
  );
  await expect(strip.getByRole('link', { name: 'خاطرة كريم' })).toHaveAttribute(
    'href',
    '#/khawater/p-author',
  );
  await expect(strip.getByRole('link', { name: 'هبة، علّق على خاطرة' })).toHaveAttribute(
    'href',
    '#/u/m-comment',
  );
  await expectNoHorizontalScroll(page);
  await expectAccessible(page);
  await snap(page, info, 'home-faces');
});

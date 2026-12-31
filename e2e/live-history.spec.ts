import { expect, test, type Page } from '@playwright/test';
import { expectAccessible, expectNoHorizontalScroll, snap } from './helpers';
import { fakeSfu, LIVE_BROWSER } from './liveSfu';
import { defaultState, mockApi, signedIn, type MockState } from './mockApi';

test.use(LIVE_BROWSER);

const FANS = [
  { id: 'f-1', name: 'منى علي', taps: 90, mine: false },
  { id: 'f-2', name: 'كريم سعد', taps: 40, mine: false },
];
const OFFER = {
  id: 'c-1',
  title: 'خصم 20% على أي شاحن',
  points_cost: 10,
  quantity: 5,
  remaining: 5,
  status: 'published',
  review_note: '',
  expires_at: null,
  redeemed: 0,
  used: 0,
};

async function open(page: Page, state: MockState, path: string) {
  await fakeSfu(page);
  await mockApi(page, state);
  await signedIn(page, state);
  await page.goto(`/#${path}`);
}

test('the host asks, times the coupon, sets a goal, and gives the top fans a gift', async ({
  page,
}, info) => {
  test.slow();
  const state = defaultState();
  state.live = {
    canHost: true,
    streams: [],
    comments: [{ id: 1, body: 'السعر كام؟', name: 'هالة محمود' }],
    status: 'live',
    viewers: 7,
    fans: FANS,
    sold: 3,
  };
  state.couponOffers = [OFFER];
  await open(page, state, '/live/new');
  const room = page.getByRole('region', { name: 'ابدأ بث مباشر' });
  const sheet = page.getByRole('dialog');
  await room.getByRole('button', { name: /ابدأ البث/ }).click();

  await room.getByRole('button', { name: 'اسأل المشاهدين' }).click();
  await sheet.getByLabel('السؤال').fill('نفتح أنهي صندوق؟');
  await sheet.getByLabel('اختيار 1').fill('الأحمر');
  await expect(sheet.getByRole('button', { name: 'ابعت السؤال' })).toBeDisabled();
  await sheet.getByLabel('اختيار 2').fill('الأزرق');
  await expectAccessible(page);
  await snap(page, info, '120-live-poll-editor', false);
  await sheet.getByRole('button', { name: 'ابعت السؤال' }).click();
  const poll = room.getByRole('region', { name: 'سؤال البث' });
  await expect(poll).toContainText('نفتح أنهي صندوق؟');
  expect(state.calls.find((c) => c.fn === 'live_poll')?.args.p_options).toEqual([
    'الأحمر',
    'الأزرق',
  ]);

  const gifts = room.getByRole('button', { name: 'ثبّت جايزة أو كوبون' });
  await gifts.click();
  await sheet.getByRole('button', { name: /خصم 20%/ }).click();
  await expect(sheet).toHaveCount(0);
  await gifts.click();
  await expect(sheet.getByText('اتباع في البث ده: 3')).toBeVisible();
  await sheet.getByRole('button', { name: '3 دقايق' }).click();
  await expect(sheet.getByText(/في البث لحد 2:\d\d|في البث لحد 3:00/)).toBeVisible();
  await sheet.getByLabel('عدد التفاعلات').fill('500');
  await expectAccessible(page);
  await snap(page, info, '121-live-gifts-more', false);
  await sheet.getByRole('button', { name: 'ابدأ الهدف' }).click();
  await expect(sheet).toHaveCount(0);
  await expect(room.getByRole('status', { name: /وصلنا 0 من 500 تفاعل/ })).toBeVisible();
  await expectAccessible(page);
  await expectNoHorizontalScroll(page);
  await snap(page, info, '122-live-host-poll', false);
  // The comments keep some room beside the question.
  await expect(room.getByText('السعر كام؟')).toBeInViewport();
  await poll.getByRole('button', { name: 'اقفل التصويت' }).click();
  await expect(poll).toContainText('خلص');
  // Put aside, brought back, then off everybody's screen.
  await poll.getByRole('button', { name: 'اركن السؤال على جنب' }).click();
  await expect(poll).toHaveCount(0);
  await expectAccessible(page);
  await snap(page, info, '122b-live-poll-aside', false);
  await room.getByRole('button', { name: 'نتيجة السؤال' }).click();
  await poll.getByRole('button', { name: 'شيله من البث' }).click();
  await expect(poll).toHaveCount(0);
  await expect(room.getByRole('button', { name: 'نتيجة السؤال' })).toHaveCount(0);
  expect(state.calls.some((c) => c.fn === 'live_poll_remove')).toBe(true);

  // A closed microphone is hard to miss.
  await room.getByRole('button', { name: 'اقفل الميكروفون' }).click();
  await expect(room.getByText('صوتك مقفول، دوس عشان يسمعوك')).toBeVisible();
  await expectAccessible(page);
  await snap(page, info, '122c-live-muted', false);
  await room.getByText('صوتك مقفول، دوس عشان يسمعوك').click();
  await expect(room.getByText('صوتك مقفول، دوس عشان يسمعوك')).toHaveCount(0);

  await room.getByRole('button', { name: 'أنهي البث' }).click();
  await sheet.getByRole('button', { name: 'أنهي البث' }).click();
  await room.getByRole('button', { name: 'هدية للأعلى تفاعلًا' }).click();
  await sheet.getByRole('button', { name: 'أول 2' }).click();
  await expectAccessible(page);
  await snap(page, info, '123-live-fan-gift', false);
  await sheet.getByRole('button', { name: 'ابعت الهدية' }).click();
  await expect(page.getByText('الهدية وصلت لـ 2 ✓')).toBeVisible();
  expect(state.calls.find((c) => c.fn === 'live_gift')?.args).toMatchObject({
    p_coupon: 'c-1',
    p_n: 2,
  });
  await expect(room.getByRole('button', { name: 'هدية للأعلى تفاعلًا' })).toHaveCount(0);
  await expectAccessible(page);
  await snap(page, info, '124-live-over', false);
  await room.getByRole('link', { name: 'الملخص كامل' }).click();
  await expect(page).toHaveURL(/my-lives\/live-9$/);
});

test('a viewer votes, sees the goal fill, and the coupon leaves on time', async ({
  page,
}, info) => {
  const state = defaultState();
  state.live = {
    canHost: false,
    streams: [{ id: 'live-1', name: 'متجر النور', title: 'عروض النهارده' }],
    comments: [
      { id: 1, body: 'السعر كام؟', name: 'هالة محمود' },
      { id: 2, body: 'عايز الأزرق', name: 'كريم سعد' },
    ],
    status: 'live',
    viewers: 24,
    coupon: { id: 'c-1', title: 'خصم 20%', points_cost: 10, remaining: 4, mine: false },
    couponLeft: 170,
    goal: { n: 5000, now: 3200, done: false, title: 'شاحن هدية' },
    poll: {
      id: 'poll-1',
      question: 'نفتح أنهي صندوق؟',
      options: ['الأحمر', 'الأزرق', 'الأخضر'],
      votes: [3, 0, 0],
      mine: null,
      open: true,
    },
  };
  await open(page, state, '/live/live-1');
  const poll = page.getByRole('region', { name: 'سؤال البث' });
  // Three answers, and «put it aside».
  await expect(poll.getByRole('button')).toHaveCount(4);
  await expect(page.getByText(/في البث لحد 2:\d\d/)).toBeVisible();
  await expect(page.getByText('فاضل 4 بس')).toBeVisible();
  await expect(page.getByRole('status', { name: /وصلنا 3,200 من 5,000 تفاعل/ })).toBeVisible();
  await expectAccessible(page);
  await expectNoHorizontalScroll(page);
  await snap(page, info, '125-live-watch-poll', false);
  await poll.getByRole('button', { name: 'الأزرق' }).click();
  await expect(poll.getByRole('listitem').nth(1)).toContainText('25%');
  await expect(poll.getByRole('button')).toHaveCount(1);
  expect(state.calls.find((c) => c.fn === 'live_poll_vote')?.args.p_choice).toBe(2);
  await expectAccessible(page);
  await snap(page, info, '126-live-watch-voted', false);

  // Its last seconds: it goes by itself, but the sheet that is open stays.
  state.live.couponLeft = 4;
  await expect(page.getByText(/في البث لحد 0:0\d/)).toBeVisible({ timeout: 8000 });
  await page.getByRole('button', { name: 'خده بـ 10 نقطة' }).click();
  state.live.coupon = null;
  state.live.couponLeft = null;
  state.live.goal = { n: 5000, now: 5000, done: true, title: 'شاحن هدية' };
  await expect(page.getByText(/في البث لحد/)).toHaveCount(0, { timeout: 8000 });
  await expect(page.getByRole('dialog')).toContainText('خصم 20%');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('status', { name: 'وصلنا! نزل «شاحن هدية»' })).toBeVisible({
    timeout: 8000,
  });

  state.live.status = 'ended';
  await page.getByRole('link', { name: 'نشاطي في البث' }).click({ timeout: 10_000 });
  await expect(page.getByText('كسبت «خلاط كهربائي»')).toBeVisible();
  await expectAccessible(page);
  await expectNoHorizontalScroll(page);
  await snap(page, info, '127-live-activity');
});

test('the host gives the prize a second round', async ({ page }, info) => {
  test.slow();
  const state = defaultState();
  state.live = {
    canHost: true,
    streams: [],
    comments: [],
    status: 'live',
    viewers: 7,
  };
  const vip = state.draws[1];
  await open(page, state, '/live/new');
  await page.getByRole('button', { name: /ابدأ البث/ }).click();
  const sheet = page.getByRole('dialog');
  await page.getByRole('button', { name: 'ثبّت جايزة أو كوبون' }).click();
  await sheet.getByRole('button', { name: /باقة عروض VIP/ }).click();
  await page.getByRole('button', { name: 'اعرض السحب' }).click();
  const stage = page.getByRole('region', { name: 'السحب المباشر' });
  const winner = (rank: number, name: string) => ({
    rank,
    name,
    phone_hint: '010•••••333',
    k: `v${String(rank)}`,
    me: false,
  });
  await expect(stage.getByRole('timer')).toBeVisible();
  const again = stage.getByRole('button', { name: 'جولة تانية للكل' });
  await expect(again).toHaveCount(0);
  Object.assign(vip, { status: 'drawn', drawnAtMin: 0, winners: [winner(1, 'مشترك 1')] });
  state.live.again = true;
  await expect(again).toBeVisible({ timeout: 25_000 });
  await expectAccessible(page);
  await snap(page, info, '128-live-again', false);
  await again.click();
  await expect(sheet).toContainText('جايزة تانية زي الأولى');
  await sheet.getByRole('button', { name: 'ابدأ الجولة' }).click();
  await expect(stage.getByRole('heading', { name: 'جولة تانية: باقة عروض VIP' })).toBeVisible();
  await expect(stage.getByRole('timer')).toBeVisible();
  await expect(stage.getByRole('listitem')).toHaveCount(0);
  await expectAccessible(page);
  await snap(page, info, '129-live-second', false);
  Object.assign(vip, { status: 'drawn', drawnAtMin: 0, winners: [winner(1, 'مشترك 2')] });
  await expect(stage.getByRole('list', { name: 'الفايزين' })).toContainText('مشترك 2', {
    timeout: 25_000,
  });
  await expect(again).toHaveCount(0);
});

test('«بثوثي»: each broadcast with its sales, fans and answers', async ({ page }, info) => {
  const state = defaultState();
  state.live = { canHost: true, streams: [], comments: [], status: 'ended', viewers: 0 };
  state.couponOffers = [OFFER];
  await open(page, state, '/my-lives');
  await expect(page.getByRole('link', { name: /بث من غير عنوان/ })).toBeVisible();
  await expectAccessible(page);
  await snap(page, info, '130-my-lives');
  await page.getByRole('link', { name: /عروض الجمعة/ }).click();
  const sales = page.getByRole('region', { name: 'كوبونات البث' });
  await expect(sales.getByRole('listitem')).toHaveCount(5);
  await sales.getByRole('button', { name: 'اعرض الكل (7)' }).click();
  await expect(sales.getByRole('listitem')).toHaveCount(7);
  await expect(page.getByRole('region', { name: 'الأسئلة' })).toContainText('40 صوت');
  await expectAccessible(page);
  await expectNoHorizontalScroll(page);
  await snap(page, info, '131-live-summary');
  await page.getByRole('button', { name: 'هدية للأعلى تفاعلًا' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'ابعت الهدية' }).click();
  await expect(page.getByRole('button', { name: 'هدية للأعلى تفاعلًا' })).toHaveCount(0);
});

test('the account menu leads to both, and a new host is told what will be there', async ({
  page,
}) => {
  const state = defaultState();
  state.live = { canHost: false, streams: [], comments: [], status: 'ended', viewers: 0 };
  await open(page, state, '/my-lives');
  await expect(page.getByText(/لسه ماعملتش بث/)).toBeVisible();
  await page.goto('/#/tree');
  await page.getByRole('button', { name: 'الحساب' }).click();
  await expect(page.getByRole('menuitem', { name: 'بثوثي' })).toHaveCount(0);
  await page.getByRole('menuitem', { name: 'نشاطي في البث' }).click();
  await expect(page).toHaveURL(/live-activity$/);
});

test('the numbers have a place in sight: «شجرتي», «خواطر», and from one to the other', async ({
  page,
}, info) => {
  const state = defaultState();
  state.live = { canHost: true, streams: [], comments: [], status: 'ended', viewers: 0 };
  await open(page, state, '/tree');
  const links = page.getByRole('navigation', { name: 'إحصاء البث' });
  await expect(links.getByRole('link')).toHaveCount(2);
  await expectAccessible(page);
  await expectNoHorizontalScroll(page);
  await snap(page, info, '134-live-links-tree', false);
  await links.getByRole('link', { name: 'نشاطي في البث' }).click();
  await expect(page.getByText('كسبت «خلاط كهربائي»')).toBeVisible();
  await links.getByRole('link', { name: 'بثوثي' }).click();
  await expect(page.getByRole('link', { name: /عروض الجمعة/ })).toBeVisible();
  await expectAccessible(page);
  await snap(page, info, '135-live-tabs', false);
  await page.goto('/#/khawater');
  await expect(page.getByRole('link', { name: 'بثوثي' })).toBeVisible();
  await expectNoHorizontalScroll(page);
  await snap(page, info, '136-live-khawater', false);

  state.live.canHost = false;
  await page.reload();
  await page.getByRole('link', { name: 'نشاطي في البث' }).click();
  await expect(page).toHaveURL(/live-activity$/);
  await expect(links).toHaveCount(0);
});

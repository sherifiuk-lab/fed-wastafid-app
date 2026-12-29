import { expect, test, type Page } from '@playwright/test';
import { expectAccessible, expectNoHorizontalScroll, snap } from './helpers';
import { adminSignedIn, mockAdmin } from './mockAdmin';
import { defaultState, mockApi, signedIn } from './mockApi';

test.use({
  permissions: ['camera', 'microphone'],
  launchOptions: {
    args: [
      '--autoplay-policy=no-user-gesture-required',
      '--use-fake-device-for-media-stream',
      '--use-fake-ui-for-media-stream',
    ],
  },
});

/** Real WebRTC against a second peer in the same page, which plays the part of Cloudflare. */
async function fakeSfu(page: Page) {
  await page.addInitScript(() => {
    const real = window.fetch.bind(window);
    const w = window as unknown as { sfu: { got: string[]; peer: RTCPeerConnection | null } };
    w.sfu = { got: [], peer: null };
    const gathered = async (pc: RTCPeerConnection) => {
      await new Promise<void>((r) => {
        if (pc.iceGatheringState === 'complete') r();
        pc.addEventListener('icegatheringstatechange', () => {
          if (pc.iceGatheringState === 'complete') r();
        });
        setTimeout(r, 1500);
      });
      return pc.localDescription?.sdp;
    };
    window.fetch = async (input, init) => {
      const url = input instanceof Request ? input.url : String(input);
      const action = /\/api\/live\/(\w+)/.exec(url)?.[1];
      if (!action) return real(input, init);
      const body = (init?.body ? JSON.parse(init.body as string) : {}) as { sdp: string };
      const ok = (x: unknown) => new Response(JSON.stringify(x), { status: 200 });
      if (action === 'status') return ok({ ready: false, missing: ['LIVE_APP_SECRET'] });
      if (action === 'publish') {
        const pc = new RTCPeerConnection();
        w.sfu.peer = pc;
        pc.addEventListener('track', (e) => {
          w.sfu.got.push(e.track.kind);
        });
        await pc.setRemoteDescription({ type: 'offer', sdp: body.sdp });
        await pc.setLocalDescription(await pc.createAnswer());
        return ok({ sdp: await gathered(pc) });
      }
      if (action === 'watch') {
        const pc = new RTCPeerConnection();
        w.sfu.peer = pc;
        const media = await navigator.mediaDevices.getUserMedia({ audio: true, video: true });
        for (const track of media.getTracks()) pc.addTransceiver(track, { direction: 'sendonly' });
        await pc.setLocalDescription(await pc.createOffer());
        return ok({ sdp: await gathered(pc), session: 's.sig' });
      }
      if (action === 'answer') {
        await w.sfu.peer?.setRemoteDescription({ type: 'answer', sdp: body.sdp });
        return ok({ ok: true });
      }
      return ok({});
    };
  });
}

/** Frames drawn so far by the page's one video. */
const shown = (page: Page) =>
  page
    .locator('video')
    .evaluate((v: HTMLVideoElement) => v.getVideoPlaybackQuality().totalVideoFrames);

test('an advertiser goes live: camera, title, viewers, comments, end', async ({ page }, info) => {
  const state = defaultState();
  state.live = { canHost: true, streams: [], comments: [], status: 'live', viewers: 7 };
  await fakeSfu(page);
  await mockApi(page, state);
  await signedIn(page, state);
  await page.goto('/#/khawater');
  await page.getByRole('link', { name: 'ابدأ بث مباشر' }).click();

  const room = page.getByRole('region', { name: 'ابدأ بث مباشر' });
  await room.getByRole('textbox', { name: /عنوان البث/ }).fill('عروض النهارده');
  await expect(room.getByRole('button', { name: /ابدأ البث/ })).toBeEnabled();
  // The iPhone's keyboard moves the visible part down inside the page: the layer follows it.
  const slide = (top: number) =>
    page.evaluate((y) => {
      const vv = window.visualViewport;
      if (!vv) return;
      Object.defineProperty(vv, 'offsetTop', { configurable: true, get: () => y });
      vv.dispatchEvent(new Event('scroll'));
    }, top);
  await slide(50);
  await expect.poll(async () => (await room.boundingBox())?.y).toBe(50);
  await slide(0);
  await expect.poll(async () => (await room.boundingBox())?.y).toBe(0);
  await expect.poll(() => shown(page), { timeout: 10_000 }).toBeGreaterThan(0);
  await snap(page, info, '95-live-ready', false);
  await expectAccessible(page);
  await room.getByRole('button', { name: /ابدأ البث/ }).click();
  await expect(room.getByText('مباشر', { exact: true })).toBeVisible();
  await expect(room.getByText('👁 7')).toBeVisible();
  expect(state.calls.find((c) => c.fn === 'live_start')?.args.p_title).toBe('عروض النهارده');
  // The picture and the sound really arrive on the other side.
  const sfu = () =>
    page.evaluate(() => {
      const s = (window as unknown as { sfu: { got: string[]; peer: RTCPeerConnection } }).sfu;
      return `${[...s.got].sort().join('+')} ${s.peer.connectionState}`;
    });
  await expect.poll(sfu, { timeout: 15_000 }).toBe('audio+video connected');

  state.live.comments.push({ id: 5, body: 'السعر كام؟', name: 'هالة محمود' });
  await expect(room.getByRole('button', { name: /السعر كام/ })).toBeVisible({ timeout: 10_000 });
  await snap(page, info, '95-live-host', false);
  await expectAccessible(page);
  await room.getByRole('button', { name: /السعر كام/ }).click({ timeout: 10_000 });
  await page.getByRole('dialog').getByRole('button', { name: 'خرّجه من البث' }).click();
  await expect(room.getByText('السعر كام؟')).toHaveCount(0);
  expect(state.calls.some((c) => c.fn === 'live_kick')).toBe(true);

  await room.getByRole('button', { name: 'اقلب الكاميرا' }).click();
  await room.getByRole('button', { name: 'اقفل الميكروفون' }).click();
  await expect(room.getByRole('button', { name: 'اقفل الميكروفون' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await room.getByRole('button', { name: 'أنهي البث' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'أنهي البث' }).click();
  await expect(room.getByText('البث خلص')).toBeVisible();
  await expect.poll(() => state.calls.some((c) => c.fn === 'live_end')).toBe(true);
});

test('the broadcast is saved as a reel, unless the host says no', async ({ page }, info) => {
  const state = defaultState();
  state.live = { canHost: true, streams: [], comments: [], status: 'live', viewers: 0 };
  await fakeSfu(page);
  await mockApi(page, state);
  await signedIn(page, state);
  const broadcast = async (ms: number) => {
    await page.getByRole('button', { name: /ابدأ البث/ }).click();
    await expect(page.getByText('مباشر', { exact: true })).toBeVisible();
    // Real recording: only time makes the piece long enough.
    await page.waitForTimeout(ms);
    await page.getByRole('button', { name: 'أنهي البث' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'أنهي البث' }).click();
    await expect(page.getByText('البث خلص')).toBeVisible();
  };
  await page.goto('/#/live/new');
  await broadcast(6500);
  await expect(page.getByText('اتحفظ في خواطر: 1 مقطع ✓')).toBeVisible({ timeout: 20_000 });
  await snap(page, info, '99-live-saved', false);
  const clip = state.calls.find((c) => c.fn === 'live_clip')?.args;
  expect(String(clip?.p_url)).toMatch(/\.(mp4|webm)$/);
  expect(Number(clip?.p_w)).toBeGreaterThan(0);
  const file = state.uploads.find((x) => String(clip?.p_url).endsWith(x)) ?? '';
  expect(state.uploadBodies[file].length).toBeGreaterThan(10_000);

  await page.getByRole('button', { name: 'ارجع لخواطر' }).click();
  await page.getByRole('link', { name: 'ابدأ بث مباشر' }).click();
  await page.getByRole('checkbox', { name: /احفظ البث/ }).uncheck();
  await broadcast(5500);
  await page.waitForTimeout(1500);
  expect(state.calls.filter((c) => c.fn === 'live_clip')).toHaveLength(1);
});

test('leaving the page ends the broadcast', async ({ page }) => {
  const state = defaultState();
  state.live = { canHost: true, streams: [], comments: [], status: 'live', viewers: 0 };
  await fakeSfu(page);
  await mockApi(page, state);
  await signedIn(page, state);
  await page.goto('/#/khawater');
  await page.getByRole('link', { name: 'ابدأ بث مباشر' }).click();
  await page.getByRole('button', { name: /ابدأ البث/ }).click();
  await expect(page.getByText('مباشر', { exact: true })).toBeVisible();
  await page.goBack();
  await expect.poll(() => state.calls.some((c) => c.fn === 'live_end')).toBe(true);
});

test('a member watches: the video plays, comments, and it ends', async ({ page }, info) => {
  const state = defaultState();
  state.live = {
    canHost: false,
    streams: [{ id: 'live-1', name: 'متجر النور', title: 'عروض النهارده' }],
    comments: [{ id: 1, body: 'منورين يا جماعة', name: 'سعيد حسن' }],
    status: 'live',
    viewers: 24,
  };
  await fakeSfu(page);
  await mockApi(page, state);
  await signedIn(page, state);
  await page.goto('/#/khawater');
  const row = page.getByRole('region', { name: 'حالات' });
  await expect(row.getByRole('link', { name: 'ابدأ بث مباشر' })).toHaveCount(0);
  await expect(row.getByRole('listitem').first().getByRole('link')).toHaveAccessibleName(
    /متجر النور/,
  );
  // Also the first post, above the pinned ones, with its own share button.
  const post = page.getByRole('article').first();
  await expect(post.getByText('🔴 بث مباشر دلوقتي')).toBeVisible();
  await expect(post.getByRole('link', { name: /اتفرج دلوقتي/ })).toHaveAttribute(
    'href',
    /\/live\/live-1$/,
  );
  await page.evaluate(() => {
    const w = window as unknown as { shared: ShareData[] };
    w.shared = [];
    const share = (d: ShareData) => {
      w.shared.push(d);
      return Promise.resolve();
    };
    Object.defineProperty(navigator, 'share', { configurable: true, value: share });
  });
  const shared = () =>
    page.evaluate(() => (window as unknown as { shared: ShareData[] }).shared.at(-1));
  await post.getByRole('button', { name: 'شارك البث' }).click();
  await expect.poll(async () => (await shared())?.url).toMatch(/\/l\/live-1\?r=/);
  expect((await shared())?.text).toContain('متجر النور');
  await expectAccessible(page);
  await snap(page, info, '96-live-row', false);
  await expectNoHorizontalScroll(page);
  await row.getByRole('link', { name: /متجر النور/ }).click();

  const room = page.getByRole('region', { name: 'بث مباشر من متجر النور' });
  await expect(room.getByText('منورين يا جماعة')).toBeVisible();
  await expect(room.getByText('بنوصّلك بالبث…')).toHaveCount(0, { timeout: 15_000 });
  await expect.poll(() => shown(page)).toBeGreaterThan(0);
  await room.getByRole('button', { name: 'شارك البث' }).click();
  await room.getByRole('textbox', { name: /اكتب تعليق/ }).fill('السلام عليكم');
  await room.getByRole('button', { name: 'ابعت' }).click();
  await expect(room.getByText('السلام عليكم')).toBeVisible();
  await snap(page, info, '97-live-watch', false);
  await expectAccessible(page);

  // The host came back on a new connection: this phone joins again by itself.
  const joins = () => state.calls.filter((c) => c.fn === 'live_join').length;
  const before = joins();
  state.live.rev = 2;
  await expect.poll(joins, { timeout: 10_000 }).toBe(before + 1);
  state.live.status = 'ended';
  await expect(room.getByText('البث خلص')).toBeVisible({ timeout: 10_000 });
  await room.getByRole('button', { name: 'ارجع لخواطر' }).click();
  await expect(page).toHaveURL(/#\/khawater$/);
});

test('nothing shows for members while nobody is live', async ({ page }) => {
  const state = defaultState();
  await mockApi(page, state);
  await signedIn(page, state);
  await page.goto('/#/khawater');
  await expect(page.getByRole('region', { name: 'حالات' })).toBeVisible();
  await expect.poll(() => state.calls.some((c) => c.fn === 'live_now')).toBe(true);
  await expect(page.locator('a[href*="/live/"]')).toHaveCount(0);
});

test('the admin turns it on and stops a broadcast', async ({ page }, info) => {
  await fakeSfu(page);
  const state = defaultState();
  await mockApi(page, state);
  const admin = await mockAdmin(page);
  await adminSignedIn(page);
  await page.goto('/#/admin/khawater');
  await page.getByRole('button', { name: '🔴 البث المباشر' }).click();
  await expect(page.getByText(/ناقص في Cloudflare: LIVE_APP_SECRET/)).toBeVisible();
  await page.getByRole('switch', { name: 'المعلنين يقدروا يبثوا' }).click();
  await page.getByRole('button', { name: 'احفظ', exact: true }).click();
  await expect(page.getByText('اتحفظ ✓')).toBeVisible();
  expect(admin.live?.on).toBe(true);
  await snap(page, info, '98-admin-live', false);
  await expectAccessible(page);
  await page.getByRole('button', { name: 'وقّف (24)' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'وقّف البث' }).click();
  await expect(page.getByText('وقف البث ✓')).toBeVisible();
  expect(admin.live?.stopped).toBe('live-1');
});

test('the host pins a line and a coupon, and is told when members cannot see it', async ({
  page,
}, info) => {
  const state = defaultState();
  state.live = {
    canHost: true,
    open: false,
    streams: [],
    comments: [{ id: 1, body: 'السعر كام؟', name: 'هالة محمود' }],
    status: 'live',
    viewers: 7,
    plans: [],
  };
  state.couponOffers = [
    {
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
    },
  ];
  await fakeSfu(page);
  await mockApi(page, state);
  await signedIn(page, state);
  await page.goto('/#/live/new');
  await expect(page.getByText(/البث مقفول للأعضاء/)).toBeVisible();

  // Announce one for later.
  await page.getByRole('button', { name: /حدد ميعاد/ }).click();
  const sheet = page.getByRole('dialog');
  await sheet.getByLabel('عنوان البث (اختياري)').fill('عروض الجمعة');
  await sheet.getByLabel('الميعاد').fill('2027-01-08T20:00');
  await expect(sheet.getByText(/بتوقيت القاهرة/)).toBeVisible();
  await expectAccessible(page);
  await sheet.getByRole('button', { name: 'أعلن الميعاد' }).click();
  await expect(page.getByText('اتعلن الميعاد ✓')).toBeVisible();
  expect(state.calls.find((c) => c.fn === 'live_plan_create')?.args.p_at).toMatch(/^2027-01-08T/);

  await page.getByRole('button', { name: /ابدأ البث/ }).click();
  await expect(page.getByText('مباشر', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'ثبّت كلام فوق البث' }).click();
  await sheet.getByRole('textbox').fill('السعر 200 جنيه');
  await sheet.getByRole('button', { name: 'ثبّت', exact: true }).click();
  await expect(page.getByRole('note')).toContainText('السعر 200 جنيه');
  await page.getByRole('button', { name: 'ثبّت كوبون في البث' }).click();
  await sheet.getByRole('button', { name: /خصم 20%/ }).click();
  await expect(sheet).toHaveCount(0);
  expect(state.live.coupon?.id).toBe('c-1');
  await page.getByRole('button', { name: /السعر كام/ }).click();
  await sheet.getByRole('button', { name: /ثبّت التعليق/ }).click();
  await expect(page.getByRole('note')).toContainText('هالة محمود: السعر كام؟');
  await expectAccessible(page);
  await expectNoHorizontalScroll(page);
  await snap(page, info, '100-live-host-pins', false);
});

test('a viewer reacts and buys the coupon without leaving', async ({ page }, info) => {
  const state = defaultState();
  state.live = {
    canHost: false,
    streams: [{ id: 'live-1', name: 'متجر النور', title: 'عروض النهارده' }],
    comments: [],
    status: 'live',
    viewers: 24,
    note: 'السعر 200 جنيه',
    reactions: { heart: 3 },
    coupon: { id: 'c-1', title: 'خصم 20%', points_cost: 10, remaining: 4, mine: false },
  };
  await fakeSfu(page);
  await mockApi(page, state);
  await signedIn(page, state);
  await page.goto('/#/live/live-1');
  await expect(page.getByRole('note')).toContainText('السعر 200 جنيه');
  const floating = page.locator('.fw-float');
  await expect(floating).toHaveCount(0);
  await page.getByRole('button', { name: 'قلب' }).click();
  await page.getByRole('button', { name: 'قلب' }).click();
  await expect(floating.first()).toBeAttached();
  await expect
    .poll(() => state.calls.find((c) => c.fn === 'live_react')?.args)
    .toMatchObject({ p_kind: 'heart', p_n: 2 });
  await expect(floating).toHaveCount(0, { timeout: 5000 });
  // Someone else's fire.
  state.live.reactions = { heart: 5, fire: 2 };
  await expect(floating.filter({ hasText: '🔥' }).first()).toBeAttached({ timeout: 8000 });
  await expectAccessible(page);
  await snap(page, info, '101-live-watch-more', false);

  await page.getByRole('button', { name: 'خده بـ 10 نقطة' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'أكّد' }).click();
  await expect(page.getByRole('dialog').getByText('FW-7K2D-9QXA')).toBeVisible();
  expect(state.calls.find((c) => c.fn === 'redeem_coupon_v2')?.args.p_coupon_id).toBe('c-1');
});

test('an announced broadcast: «فكّرني» for members, cancel for its host', async ({ page }, info) => {
  const state = defaultState();
  state.live = {
    canHost: true,
    streams: [],
    comments: [],
    status: 'live',
    viewers: 0,
    plans: [
      { id: 'plan-1', name: 'متجر النور', title: 'عروض الجمعة', reminded: false, mine: false },
      { id: 'plan-2', name: 'منى علي', title: '', reminded: false, mine: true },
    ],
  };
  await mockApi(page, state);
  await signedIn(page, state);
  await page.goto('/#/khawater');
  const theirs = page.getByRole('article', { name: 'بث جاي من متجر النور' });
  await theirs.getByRole('button', { name: /فكّرني/ }).click();
  await expect(theirs.getByRole('button', { name: 'هنفكّرك ✓' })).toBeVisible();
  await snap(page, info, '102-live-plans', false);
  await expectAccessible(page);
  await expectNoHorizontalScroll(page);
  const mine = page.getByRole('article', { name: 'بث جاي من منى علي' });
  await expect(mine.getByRole('button', { name: /فكّرني/ })).toHaveCount(0);
  await mine.getByRole('button', { name: 'الغي الميعاد' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'الغي الميعاد' }).click();
  await expect(mine).toHaveCount(0);
});

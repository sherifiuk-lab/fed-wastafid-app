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
    const w = window as unknown as {
      sfu: { got: string[]; spoke: string[]; peer: RTCPeerConnection | null };
    };
    w.sfu = { got: [], spoke: [], peer: null };
    const voices = new Map<string, RTCPeerConnection>();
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
      const body = (init?.body ? JSON.parse(init.body as string) : {}) as {
        sdp: string;
        session: string;
      };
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
      if (action === 'speak') {
        const pc = new RTCPeerConnection();
        pc.addEventListener('track', (e) => {
          w.sfu.spoke.push(e.track.kind);
        });
        await pc.setRemoteDescription({ type: 'offer', sdp: body.sdp });
        await pc.setLocalDescription(await pc.createAnswer());
        return ok({ sdp: await gathered(pc) });
      }
      if (action === 'hear') {
        const pc = new RTCPeerConnection();
        const media = await navigator.mediaDevices.getUserMedia({ audio: true });
        for (const track of media.getTracks()) pc.addTransceiver(track, { direction: 'sendonly' });
        await pc.setLocalDescription(await pc.createOffer());
        const session = `voice-${String(voices.size)}`;
        voices.set(session, pc);
        return ok({ sdp: await gathered(pc), session });
      }
      if (action === 'answer') {
        await (voices.get(body.session) ?? w.sfu.peer)?.setRemoteDescription({
          type: 'answer',
          sdp: body.sdp,
        });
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
  // Three, two, one; and back again while there is time.
  await room.getByRole('button', { name: /ابدأ البث/ }).click();
  await expect(room.getByRole('timer')).toBeVisible();
  await snap(page, info, '95-live-count', false);
  await room.getByRole('button', { name: 'استنى، لسه مش جاهز' }).click();
  expect(state.calls.some((c) => c.fn === 'live_start')).toBe(false);
  await room.getByRole('button', { name: /ابدأ البث/ }).click();
  await expect(room.getByText('مباشر', { exact: true })).toBeVisible({ timeout: 15_000 });
  await expect(room.getByText('7 بيتفرجوا')).toBeVisible();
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
    await expect(page.getByText('مباشر', { exact: true })).toBeVisible({ timeout: 15_000 });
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
  await expect(page.getByText('مباشر', { exact: true })).toBeVisible({ timeout: 15_000 });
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
  await expect(page.getByText('مباشر', { exact: true })).toBeVisible({ timeout: 15_000 });
  await page.getByRole('button', { name: 'ثبّت كلام فوق البث' }).click();
  await sheet.getByRole('textbox').fill('السعر 200 جنيه');
  await sheet.getByRole('button', { name: 'ثبّت', exact: true }).click();
  await expect(page.getByRole('note')).toContainText('السعر 200 جنيه');
  await page.getByRole('button', { name: 'ثبّت جايزة أو كوبون' }).click();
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

/** Sideways over the picture with one finger. */
const swipe = (page: Page, dx: number) =>
  page.locator('video').evaluate((v, d) => {
    const at = (type: string, x: number) =>
      v.dispatchEvent(
        new PointerEvent(type, {
          bubbles: true,
          isPrimary: true,
          pointerType: 'touch',
          clientX: x,
          clientY: 300,
        }),
      );
    at('pointerdown', 180);
    at('pointermove', 180 + d / 2);
    at('pointerup', 180 + d);
  }, dx);

test('a viewer swipes the comments away, sees the top fans, and talks with the host', async ({
  page,
}, info) => {
  test.slow();
  const state = defaultState();
  state.live = {
    canHost: false,
    streams: [{ id: 'live-1', name: 'متجر النور', title: 'عروض النهارده' }],
    comments: [{ id: 1, body: 'مساء الخير', name: 'هالة محمود' }],
    status: 'live',
    viewers: 24,
    reactions: { heart: 1200 },
    fans: [
      { id: 'f-1', name: 'كريم سعد', taps: 640, mine: false },
      { id: 'f-2', name: 'منى علي', taps: 210, mine: true },
    ],
    mine: { taps: 210, points: 2 },
    speakers: [{ id: 'g-1', name: 'هالة محمود', rev: 1, mine: false }],
  };
  await fakeSfu(page);
  await mockApi(page, state);
  await signedIn(page, state);
  await page.goto('/#/live/live-1');
  const box = page.getByRole('textbox', { name: 'اكتب تعليق…' });
  const heart = page.getByRole('button', { name: 'قلب' });
  await expect(page.getByText('مساء الخير')).toBeVisible();

  // Somebody already talks: their voice really arrives.
  const strips = page.getByRole('list', { name: 'بيتكلم مع صاحب البث' });
  await expect(strips.getByText('هالة محمود')).toBeVisible();
  await expect
    .poll(
      () => page.locator('audio').evaluate((a: HTMLAudioElement) => (a.paused ? 0 : a.currentTime)),
      { timeout: 15_000 },
    )
    .toBeGreaterThan(0);

  // Beside the heart, the others are one tap away.
  await expect(page.getByRole('button', { name: 'ضحك' })).toHaveCount(0);
  await page.getByRole('button', { name: 'تفاعلات تانية' }).click();
  await expect(page.getByRole('button', { name: 'ضحك' })).toBeVisible();
  await page.getByRole('button', { name: 'تفاعلات تانية' }).click();

  // Away to the right: all the reactions are at the bottom.
  await swipe(page, 120);
  await expect(box).toBeHidden();
  const tall = page.viewportSize()?.height ?? 0;
  await expect.poll(async () => (await heart.boundingBox())?.y ?? 0).toBeGreaterThan(tall - 110);
  await expect(page.getByRole('button', { name: 'ضحك' })).toBeVisible();
  state.live.comments.push({ id: 2, body: 'لسه واصل', name: 'كريم سعد' });
  await expect(page.getByRole('button', { name: 'اظهر التعليقات' })).toContainText('1', {
    timeout: 8000,
  });
  await expectAccessible(page);
  await expectNoHorizontalScroll(page);
  await snap(page, info, '103-live-chat-hidden', false);
  await swipe(page, -120);
  await expect(box).toBeVisible();

  // A tap on the picture is a heart.
  await page.locator('video').click({ position: { x: 180, y: 300 } });
  await expect
    .poll(() => state.calls.find((c) => c.fn === 'live_react')?.args)
    .toMatchObject({ p_kind: 'heart', p_n: 1 });

  await page.getByRole('button', { name: /اعرض الأعلى تفاعلًا/ }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByRole('listitem')).toHaveCount(2);
  await expect(sheet.getByText(/كسبت من البث ده/)).toBeVisible();
  await expect(sheet.getByText(/كل 100 تفاعل = 1 نقطة/)).toBeVisible();
  await expectAccessible(page);
  await snap(page, info, '104-live-fans', false);
  await page.keyboard.press('Escape');

  // Paid while watching.
  state.live.mine = { taps: 300, points: 3 };
  await expect(page.getByText(/نقطة ✓/)).toBeVisible({ timeout: 8000 });

  // Ask, get a yes, open the microphone, mute, stop.
  await page.getByRole('button', { name: 'اطلب تتكلم' }).click();
  await expect(page.getByRole('button', { name: /طلبت تتكلم/ })).toBeVisible();
  const spoke = () =>
    page.evaluate(() => (window as unknown as { sfu: { spoke: string[] } }).sfu.spoke.join('+'));
  state.live.speak = 'allowed';
  await expect(sheet.getByText('صاحب البث وافق تتكلم')).toBeVisible({ timeout: 8000 });
  expect(await spoke()).toBe('');
  await expectAccessible(page);
  await sheet.getByRole('button', { name: /افتح الميكروفون/ }).click();
  await expect(strips.getByText('إنت على الهوا')).toBeVisible();
  expect(await spoke()).toBe('audio');
  await expectAccessible(page);
  await expectNoHorizontalScroll(page);
  await snap(page, info, '105-live-speaking', false);
  await strips.getByRole('button', { name: 'اقفل ميكروفونك' }).click();
  await expect(strips.getByText('الميكروفون مقفول مؤقتًا')).toBeVisible();
  await strips.getByRole('button', { name: 'خلّصت كلام' }).click();
  await expect(strips.getByRole('listitem')).toHaveCount(1);
  await expect(sheet).toHaveCount(0);
});

test('an invited viewer says no; one the host silences is told', async ({ page }) => {
  const state = defaultState();
  state.live = {
    canHost: false,
    streams: [{ id: 'live-1', name: 'متجر النور', title: '' }],
    comments: [],
    status: 'live',
    viewers: 3,
    speak: 'invited',
  };
  await fakeSfu(page);
  await mockApi(page, state);
  await signedIn(page, state);
  await page.goto('/#/live/live-1');
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByText('صاحب البث بيدعيك تتكلم معاه')).toBeVisible();
  await sheet.getByRole('button', { name: 'مش دلوقتي' }).click();
  await expect(sheet).toHaveCount(0);
  expect(state.calls.find((c) => c.fn === 'live_speak_ask')?.args.p_on).toBe(false);
  expect(state.calls.some((c) => c.fn === 'live_speak_ticket')).toBe(false);
  // Closed just now, the sheet waits a few seconds before another invitation.
  state.live.speak = 'invited';
  await sheet.getByRole('button', { name: /افتح الميكروفون/ }).click({ timeout: 15_000 });
  await expect(page.getByText('إنت على الهوا')).toBeVisible();
  await page.waitForTimeout(500);
  state.live.speak = null;
  state.live.speakers = [];
  await expect(page.getByText('الميكروفون اتقفل')).toBeVisible({ timeout: 8000 });
});

test('the host lets one talk, invites another, and takes the microphone back', async ({
  page,
}, info) => {
  const state = defaultState();
  state.live = {
    canHost: true,
    streams: [],
    comments: [{ id: 1, body: 'ممكن أسأل؟', name: 'هالة محمود' }],
    status: 'live',
    viewers: 7,
    reactions: { heart: 40 },
    fans: [{ id: 'g-1', name: 'هالة محمود', taps: 40, mine: false }],
    guests: [
      { id: 'g-1', name: 'هالة محمود', status: 'asked' },
      { id: 'g-2', name: 'كريم سعد', status: 'off' },
    ],
  };
  await fakeSfu(page);
  await mockApi(page, state);
  await signedIn(page, state);
  await page.goto('/#/live/new');
  await page.getByRole('button', { name: /ابدأ البث/ }).click();
  await page.getByRole('button', { name: /عايز يتكلم/ }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByText('طالب يتكلم')).toBeVisible();
  await expectAccessible(page);
  await snap(page, info, '106-live-guests', false);
  await sheet.getByRole('button', { name: 'وافق هالة محمود' }).click();
  await expect(sheet.getByText('مستنيين يفتح الميكروفون')).toBeVisible();
  await sheet.getByRole('button', { name: 'ادعيه كريم سعد' }).click();
  await expect(sheet.getByText('مستنيين يفتح الميكروفون')).toHaveCount(2);
  await page.keyboard.press('Escape');
  state.live.speakers = [
    { id: 'g-1', name: 'هالة محمود', rev: 1, mine: false },
    { id: 'g-2', name: 'كريم سعد', rev: 1, mine: false },
  ];
  await expect(page.locator('audio')).toHaveCount(2, { timeout: 8000 });
  await expectAccessible(page);
  await expectNoHorizontalScroll(page);
  await snap(page, info, '107-live-host-voices', false);
  await page.getByRole('button', { name: 'اقفل ميكروفون كريم سعد' }).click();
  await expect(page.locator('audio')).toHaveCount(1);
  await page.getByRole('button', { name: 'اخفي التعليقات' }).click();
  await expect(page.getByText('ممكن أسأل؟')).toBeHidden();
});

test('a guest is heard in the saved reel, even while the host is muted', async ({ page }) => {
  const state = defaultState();
  state.live = {
    canHost: true,
    streams: [],
    comments: [],
    status: 'live',
    viewers: 1,
    speakers: [{ id: 'g-1', name: 'هالة محمود', rev: 1, mine: false }],
  };
  await fakeSfu(page);
  await mockApi(page, state);
  await signedIn(page, state);
  await page.goto('/#/live/new');
  await page.getByRole('button', { name: 'اقفل الميكروفون' }).click();
  await page.getByRole('button', { name: /ابدأ البث/ }).click();
  await expect(page.locator('audio')).toHaveCount(1);
  await page.waitForTimeout(8000);
  await page.getByRole('button', { name: 'أنهي البث' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'أنهي البث' }).click();
  await expect(page.getByText('اتحفظ في خواطر: 1 مقطع ✓')).toBeVisible({ timeout: 20_000 });
  const url = String(state.calls.find((c) => c.fn === 'live_clip')?.args.p_url);
  const file = state.uploads.find((x) => url.endsWith(x)) ?? '';
  // The file alone, without the upload form around it.
  const form = state.uploadBodies[file];
  const clip = form.subarray(form.indexOf('ftyp') - 4, form.lastIndexOf('\r\n------'));
  const loudest = await page.evaluate(async (b64) => {
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const sound = await new OfflineAudioContext(1, 1, 48000).decodeAudioData(bytes.buffer);
    return sound.getChannelData(0).reduce((a, x) => Math.max(a, Math.abs(x)), 0);
  }, clip.toString('base64'));
  expect(loudest).toBeGreaterThan(0.02);
});

test('a viewer joins the prize and sees its draw on the whole screen', async ({ page }, info) => {
  test.slow();
  const state = defaultState();
  const draw = state.draws[0];
  state.member.points = 50;
  state.live = {
    canHost: false,
    streams: [{ id: 'live-1', name: 'متجر النور', title: 'سحب النهارده' }],
    comments: [{ id: 1, body: 'يا رب أكسب', name: 'هالة محمود' }],
    status: 'live',
    viewers: 21,
    prize: { id: draw.reward_id, show: false, ready: false },
  };
  await fakeSfu(page);
  await mockApi(page, state);
  await signedIn(page, state);
  await page.goto('/#/live/live-1');
  const prize = page.getByRole('region', { name: 'جايزة البث' });
  await expect(prize.getByText('4 من 10')).toBeVisible();
  await expect.poll(() => shown(page), { timeout: 15_000 }).toBeGreaterThan(0);
  await expectAccessible(page);
  await snap(page, info, '108-live-prize', false);
  await prize.getByRole('button', { name: 'انضم بـ 5 نقطة' }).click();
  const sheet = page.getByRole('dialog');
  // The photo is asked for once, here as on the prizes page.
  const next = sheet.getByRole('button', { name: 'كمّل' });
  if (await next.isVisible()) await next.click();
  await sheet.getByRole('button', { name: /انضم/ }).click();
  await expect(prize.getByText('إنت في السحب ✓')).toBeVisible();
  expect(page.url()).toContain('/live/live-1');

  const big = await page.locator('video').boundingBox();
  Object.assign(draw, { status: 'counting', drawAtMin: 0.2, joined: 10 });
  state.live.prize = { id: draw.reward_id, show: true, ready: true };
  const stage = page.getByRole('region', { name: 'السحب المباشر' });
  await expect(stage).toBeVisible({ timeout: 10_000 });
  await expect(page.getByText('يا رب أكسب')).toBeHidden();
  const small = await page.locator('video').boundingBox();
  expect(small?.width).toBeLessThan((big?.width ?? 0) / 2.5);
  // The host is in the middle of the wheel.
  const wheel = await stage.locator('[data-wheel]').boundingBox();
  const middle = (at = 0, size = 0) => at + size / 2;
  expect(Math.abs(middle(small?.x, small?.width) - middle(wheel?.x, wheel?.width))).toBeLessThan(3);
  expect(Math.abs(middle(small?.y, small?.height) - middle(wheel?.y, wheel?.height))).toBeLessThan(
    3,
  );
  await expect(stage.getByRole('timer')).toBeVisible({ timeout: 10_000 });
  await expectAccessible(page);
  await expectNoHorizontalScroll(page);
  await snap(page, info, '109-live-draw', false);

  // The time comes: the wheel spins to the winner the server chose.
  Object.assign(draw, {
    status: 'drawn',
    drawnAtMin: 0,
    winners: [{ rank: 1, name: 'منى علي', phone_hint: '010•••••678', k: 'me', me: true }],
  });
  const winners = stage.getByRole('list', { name: 'الفايزين' });
  await expect(winners.getByText(/منى علي/)).toBeVisible({ timeout: 45_000 });
  await expect(stage.getByRole('button', { name: /جايزت/ })).toBeVisible({ timeout: 10_000 });
  await expectAccessible(page);
  await snap(page, info, '110-live-winner', false);

  // The video back, for this viewer only, and the draw again.
  await stage.getByRole('button', { name: 'كبّر البث' }).click();
  await expect(stage).toHaveCount(0);
  await expect(page.getByText('يا رب أكسب')).toBeVisible();
  await prize.getByRole('button', { name: 'السحب' }).click();
  await expect(winners.getByText(/منى علي/)).toBeVisible();
});

test('the host pins a prize and puts its draw on the screen', async ({ page }, info) => {
  test.slow();
  const state = defaultState();
  state.live = { canHost: true, streams: [], comments: [], status: 'live', viewers: 7 };
  await fakeSfu(page);
  await mockApi(page, state);
  await signedIn(page, state);
  await page.goto('/#/live/new');
  await page.getByRole('button', { name: /ابدأ البث/ }).click();
  await page.getByRole('button', { name: 'ثبّت جايزة أو كوبون' }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByRole('button', { name: /قسيمة خصم/ })).toBeVisible();
  await expectAccessible(page);
  await snap(page, info, '111-live-gifts', false);
  await sheet.getByRole('button', { name: /باقة عروض VIP/ }).click();
  await page.getByRole('button', { name: 'اعرض السحب' }).click();
  const stage = page.getByRole('region', { name: 'السحب المباشر' });
  await expect(stage.getByRole('timer')).toBeVisible();
  await expect
    .poll(async () => (await page.locator('video').boundingBox())?.width)
    .toBeLessThan(150);
  await expectAccessible(page);
  await expectNoHorizontalScroll(page);
  await snap(page, info, '112-live-host-draw', false);
  // «اسحب دلوقتي»: ten seconds instead of ten minutes.
  await stage.getByRole('button', { name: 'اسحب دلوقتي' }).click();
  await sheet.getByRole('button', { name: 'اسحب دلوقتي' }).click();
  await expect(stage.getByRole('timer')).toHaveText(/^\d+$/);
  await expect(stage.getByRole('button', { name: 'اسحب دلوقتي' })).toHaveCount(0);
  // The reel of the draw: the wheel is in it, not the camera alone.
  const vip = state.draws[1];
  Object.assign(vip, {
    status: 'drawn',
    drawnAtMin: 0,
    winners: [{ rank: 1, name: 'مشترك 3', phone_hint: '010•••••333', k: 'v2', me: false }],
  });
  await expect(stage.getByRole('list', { name: 'الفايزين' })).toContainText('مشترك 3', {
    timeout: 25_000,
  });
  await page.waitForTimeout(1500);
  await stage.getByRole('button', { name: 'ارجع للبث' }).click();
  await expect(stage).toHaveCount(0);
  await expect
    .poll(
      () =>
        state.calls.filter((c) => c.fn === 'live_clip' && c.args.p_w === 720 && c.args.p_h === 1280)
          .length,
      { timeout: 20_000 },
    )
    .toBe(1);
});

test('the wheel is shown before its time and fills up as people join', async ({ page }, info) => {
  const state = defaultState();
  const draw = state.draws[0];
  state.live = {
    canHost: true,
    streams: [],
    comments: [],
    status: 'live',
    viewers: 7,
    prize: { id: draw.reward_id, show: false, ready: false },
    newest: ['هالة'],
  };
  await fakeSfu(page);
  await mockApi(page, state);
  await signedIn(page, state);
  await page.goto('/#/live/new');
  await page.getByRole('button', { name: /ابدأ البث/ }).click();
  await page.getByRole('button', { name: 'اعرض السحب' }).click();
  const stage = page.getByRole('region', { name: 'السحب المباشر' });
  await expect(stage.getByText('انضم 4 من 10')).toBeVisible();
  await expect(stage.getByRole('button', { name: 'اسحب دلوقتي' })).toHaveCount(0);
  draw.joined = 5;
  draw.wheel = [...draw.wheel, { n: 'منى علي', k: 'a5' }];
  state.live.newest = ['منى علي', 'هالة'];
  // Within one round of asking, not half a minute later.
  await expect(stage.getByText('انضم 5 من 10')).toBeVisible({ timeout: 8000 });
  await expect(stage.getByText(/آخر واحد انضم: منى علي/)).toBeVisible();
  await expectAccessible(page);
  await snap(page, info, '113-live-wheel-fills', false);
});

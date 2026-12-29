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

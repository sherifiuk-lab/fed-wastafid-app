import { expect, test, type Page } from '@playwright/test';
import { expectAccessible, expectNoHorizontalScroll, snap } from './helpers';
import { fakeSfu, LIVE_BROWSER } from './liveSfu';
import { defaultState, mockApi, signedIn } from './mockApi';

const COMPUTER =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36';

test.use(LIVE_BROWSER);

const host = async (page: Page) => {
  const state = defaultState();
  state.live = { canHost: true, streams: [], comments: [], status: 'live', viewers: 3 };
  await fakeSfu(page);
  await mockApi(page, state);
  await signedIn(page, state);
  return state;
};

/**
 * The shape (width over height) of the picture the other side really gets. Not its size: a busy
 * computer sends a smaller one.
 */
const sent = (page: Page) =>
  page.evaluate(async () => {
    const { peer } = (window as unknown as { sfu: { peer: RTCPeerConnection } }).sfu;
    let shape = 0;
    (await peer.getStats()).forEach(
      (x: { type: string; kind?: string; frameWidth?: number; frameHeight?: number }) => {
        if (x.type === 'inbound-rtp' && x.kind === 'video')
          shape = (x.frameWidth ?? 0) / (x.frameHeight ?? 1);
      },
    );
    return shape;
  });

/** The size of what the host sends, before it is made smaller. */
const made = (page: Page) =>
  page
    .locator('section.fw-live > video')
    .evaluate((v: HTMLVideoElement) => `${String(v.videoWidth)}x${String(v.videoHeight)}`);

/** How loud the other side hears it, from 0 to 1, over two seconds. */
const loud = (page: Page) =>
  page.evaluate(async () => {
    const w = window as unknown as { sfu: { peer: RTCPeerConnection }; ear?: HTMLAudioElement };
    const { peer } = w.sfu;
    // Sound that nobody plays is not counted.
    if (!w.ear) {
      w.ear = new Audio();
      w.ear.srcObject = new MediaStream(
        peer.getReceivers().flatMap((x) => (x.track.kind === 'audio' ? [x.track] : [])),
      );
      await w.ear.play();
    }
    const read = async () => {
      let energy = 0;
      let time = 0;
      (await peer.getStats()).forEach(
        (x: {
          type: string;
          kind?: string;
          totalAudioEnergy?: number;
          totalSamplesDuration?: number;
        }) => {
          if (x.type !== 'inbound-rtp' || x.kind !== 'audio') return;
          energy = x.totalAudioEnergy ?? 0;
          time = x.totalSamplesDuration ?? 0;
        },
      );
      return { energy, time };
    };
    const a = await read();
    await new Promise((r) => setTimeout(r, 2000));
    const b = await read();
    return b.time > a.time ? Math.sqrt((b.energy - a.energy) / (b.time - a.time)) : -1;
  });

test.describe('from a computer', () => {
  test.use({ userAgent: COMPUTER });

  test('the host broadcasts the screen, part of it, and back to the camera', async ({
    page,
  }, info) => {
    const state = await host(page);
    await page.goto('/#/live/new');
    const room = page.getByRole('region', { name: 'ابدأ بث مباشر' });
    await expect(room.getByRole('button', { name: /ابدأ البث/ })).toBeEnabled();
    await room.getByRole('button', { name: 'شاشة الجهاز' }).click();
    await expect(room.getByRole('button', { name: 'شاشة الجهاز' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await snap(page, info, '120-live-screen-ready', false);
    await expectAccessible(page);
    await room.getByRole('button', { name: /ابدأ البث/ }).click();
    await expect(room.getByText('مباشر', { exact: true })).toBeVisible({ timeout: 15_000 });
    await expect.poll(() => made(page)).toBe('1920x1080');
    await expect.poll(() => sent(page), { timeout: 20_000 }).toBeCloseTo(1280 / 720, 1);
    await expectNoHorizontalScroll(page);
    // Everything else is where it was.
    for (const name of ['ثبّت جايزة أو كوبون', 'اسأل المشاهدين', 'ثبّت كلام فوق البث'])
      await expect(room.getByRole('button', { name })).toBeVisible();
    await snap(page, info, '121-live-screen-host', false);

    // Part of it: only that leaves the device.
    await room.getByRole('button', { name: 'الشاشة والصوت' }).click();
    const panel = page.getByRole('dialog');
    await panel.getByRole('button', { name: 'جزء منه' }).click();
    await expect.poll(() => made(page)).toBe('1344x756');
    await snap(page, info, '122-live-screen-part', false);
    await expectAccessible(page);
    const corner = panel.getByRole('button', { name: /تحت على اليمين/ });
    await corner.press('ArrowLeft');
    await corner.press('ArrowLeft');
    await expect.poll(() => made(page)).toBe('1152x756');
    await expect.poll(() => sent(page), { timeout: 20_000 }).toBeCloseTo(1152 / 756, 1);
    const at = await corner.boundingBox();
    const whole = await panel.getByLabel('الشاشة كلها').boundingBox();
    if (!at || !whole) throw new Error('no picture');
    await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2);
    await page.mouse.down();
    await page.mouse.move(at.x + at.width / 2 - whole.width * 0.2, at.y + at.height / 2, {
      steps: 4,
    });
    await page.mouse.up();
    await expect.poll(() => sent(page), { timeout: 20_000 }).toBeLessThan(1.15);
    await panel.getByRole('button', { name: 'كل اللي اخترته' }).click();
    await expect.poll(() => made(page)).toBe('1920x1080');
    await expect.poll(() => sent(page), { timeout: 20_000 }).toBeCloseTo(1280 / 720, 1);

    // Both sounds off is silence; the microphone button on the broadcast is the same switch.
    const mic = panel.getByRole('checkbox', { name: 'المايك' });
    const device = panel.getByRole('checkbox', { name: 'الجهاز أو اللعبة' });
    await expect(device).toBeChecked();
    await expect.poll(() => loud(page), { timeout: 20_000 }).toBeGreaterThan(0.001);
    await mic.uncheck();
    await expect.poll(() => loud(page), { timeout: 20_000 }).toBeGreaterThan(0.001);
    await device.uncheck();
    await expect.poll(() => loud(page), { timeout: 20_000 }).toBeLessThan(0.0005);
    await device.check();
    await panel.getByRole('slider', { name: 'مستوى صوت الجهاز أو اللعبة' }).fill('0');
    await expect.poll(() => loud(page), { timeout: 20_000 }).toBeLessThan(0.0005);
    await panel.getByRole('slider', { name: 'مستوى صوت الجهاز أو اللعبة' }).fill('60');
    await expect.poll(() => loud(page), { timeout: 20_000 }).toBeGreaterThan(0.001);
    await page.keyboard.press('Escape');
    await expect(room.getByRole('button', { name: 'اقفل الميكروفون' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    await room.getByRole('button', { name: 'الشاشة والصوت' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'ارجع للكاميرا' }).click();
    await expect(room.getByRole('button', { name: 'اقلب الكاميرا' })).toBeVisible();
    expect(state.calls.some((c) => c.fn === 'live_end')).toBe(false);
    expect(state.calls.filter((c) => c.fn === 'live_start')).toHaveLength(1);
  });

  test('the face of the host goes over the screen: dragged, square, bigger, and off', async ({
    page,
  }, info) => {
    const state = await host(page);
    await page.goto('/#/live/new');
    const room = page.getByRole('region', { name: 'ابدأ بث مباشر' });
    await expect(room.getByRole('button', { name: /ابدأ البث/ })).toBeEnabled();
    await room.getByRole('button', { name: 'شاشة الجهاز' }).click();
    await room.getByRole('button', { name: 'ظهّر الكاميرا' }).click();
    const face = room.getByRole('button', { name: 'صورتك، اسحبها لأي مكان' });
    await expect(face).toBeVisible();
    await snap(page, info, '124-live-face-ready', false);
    await expectAccessible(page);
    await room.getByRole('button', { name: /ابدأ البث/ }).click();
    await expect(room.getByText('مباشر', { exact: true })).toBeVisible({ timeout: 15_000 });
    await expect.poll(() => made(page)).toBe('1280x720');
    await expect.poll(() => sent(page), { timeout: 20_000 }).toBeCloseTo(1280 / 720, 1);

    // The white ring is painted in the picture itself, exactly under the handle.
    const ringAt = async () => {
      const box = await face.boundingBox();
      if (!box) throw new Error('no face');
      return page.locator('section.fw-live > video').evaluate(
        (v: HTMLVideoElement, at) => {
          const r = v.getBoundingClientRect();
          const k = Math.min(r.width / v.videoWidth, r.height / v.videoHeight);
          const x = (at.x - r.x - (r.width - v.videoWidth * k) / 2) / k;
          const y = (at.y - r.y) / k;
          const c = document.createElement('canvas');
          c.width = v.videoWidth;
          c.height = v.videoHeight;
          const g = c.getContext('2d');
          g?.drawImage(v, 0, 0);
          return Math.min(...(g?.getImageData(Math.round(x), Math.round(y) + 2, 1, 1).data ?? [0]));
        },
        { x: box.x + box.width / 2, y: box.y },
      );
    };
    await expect.poll(ringAt).toBeGreaterThan(200);
    const was = await face.boundingBox();
    if (!was) throw new Error('no face');
    await page.mouse.move(was.x + was.width / 2, was.y + was.height / 2);
    await page.mouse.down();
    await page.mouse.move(was.x - 90, was.y + was.height / 2 + 30, { steps: 5 });
    await page.mouse.up();
    await expect.poll(async () => (await face.boundingBox())?.x).toBeLessThan(was.x - 80);
    await expect.poll(ringAt).toBeGreaterThan(200);
    // A drag is not a swipe: the comments stay.
    await expect(room.getByRole('textbox', { name: /اكتب تعليق/ })).toBeVisible();

    // A tap on the face has its tools.
    await face.click();
    await room.getByRole('button', { name: 'مربع' }).click();
    await room.getByRole('slider', { name: 'الحجم' }).fill('45');
    await expect
      .poll(async () => (await face.boundingBox())?.width)
      .toBeGreaterThan(was.width * 1.3);
    await expect.poll(ringAt).toBeGreaterThan(200);
    await snap(page, info, '125-live-face-host', false);
    await expectAccessible(page);
    await expectNoHorizontalScroll(page);

    // With part of the screen only, and from the sheet.
    await room.getByRole('button', { name: 'الشاشة والصوت' }).click();
    const panel = page.getByRole('dialog');
    await panel.getByRole('button', { name: 'جزء منه' }).click();
    await expect(panel.getByRole('button', { name: /صورتك/ })).toBeVisible();
    await snap(page, info, '126-live-face-panel', false);
    await expectAccessible(page);
    await panel.getByRole('switch', { name: /كاميرتك فوق الشاشة/ }).click();
    await expect.poll(() => made(page)).toBe('1344x756');
    await panel.getByRole('switch', { name: /كاميرتك فوق الشاشة/ }).click();
    await expect.poll(() => made(page)).toBe('1280x720');
    await page.keyboard.press('Escape');
    if (!(await room.getByRole('button', { name: 'اخفي الكاميرا' }).isVisible()))
      await face.click();
    await room.getByRole('button', { name: 'اخفي الكاميرا' }).click();
    await expect(face).toHaveCount(0);
    await expect(room.getByRole('button', { name: 'ظهّر الكاميرا' })).toBeVisible();
    expect(state.calls.filter((c) => c.fn === 'live_start')).toHaveLength(1);
  });

  test('sharing that stops is said, and the broadcast goes on; it is saved too', async ({
    page,
  }) => {
    const state = await host(page);
    await page.addInitScript(() => {
      const devices = navigator.mediaDevices;
      const real = devices.getDisplayMedia.bind(devices);
      devices.getDisplayMedia = async (o) => {
        const m = await real(o);
        (window as unknown as { shared: MediaStream }).shared = m;
        return m;
      };
    });
    await page.goto('/#/live/new');
    const room = page.getByRole('region', { name: 'ابدأ بث مباشر' });
    await expect(room.getByRole('button', { name: /ابدأ البث/ })).toBeEnabled();
    await room.getByRole('button', { name: 'شاشة الجهاز' }).click();
    await expect(room.getByRole('button', { name: 'الشاشة والصوت' })).toBeVisible();
    await room.getByRole('button', { name: /ابدأ البث/ }).click();
    await expect(room.getByText('مباشر', { exact: true })).toBeVisible({ timeout: 15_000 });
    // Real recording: only time makes the piece long enough.
    await page.waitForTimeout(6500);
    // «Stop sharing» in the browser's own bar.
    await page.evaluate(() => {
      const [track] = (window as unknown as { shared: MediaStream }).shared.getVideoTracks();
      track.stop();
      track.dispatchEvent(new Event('ended'));
    });
    const again = room.getByRole('button', { name: /مشاركة الشاشة وقفت/ });
    await expect(again).toBeVisible();
    await again.click();
    await expect(again).toHaveCount(0);
    await expect.poll(() => made(page)).toBe('1920x1080');
    await expect.poll(() => sent(page), { timeout: 20_000 }).toBeCloseTo(1280 / 720, 1);
    expect(state.calls.some((c) => c.fn === 'live_end')).toBe(false);
    await expect
      .poll(() => state.calls.some((c) => c.fn === 'live_clip'), { timeout: 20_000 })
      .toBe(true);
  });

  test('without a camera the screen can still go out', async ({ page }) => {
    await host(page);
    await page.addInitScript(() => {
      const devices = navigator.mediaDevices;
      const real = devices.getUserMedia.bind(devices);
      devices.getUserMedia = (o) =>
        o?.video ? Promise.reject(new DOMException('no camera', 'NotFoundError')) : real(o);
    });
    await page.goto('/#/live/new');
    await expect(page.getByText(/محتاجين إذن الكاميرا/)).toBeVisible();
    await page.getByRole('button', { name: 'شاشة الجهاز' }).click();
    await expect(page.getByRole('button', { name: /ابدأ البث/ })).toBeEnabled();
    await page.getByRole('button', { name: 'ظهّر الكاميرا' }).click();
    await expect(page.getByText('الكاميرا مش متاحة، والشاشة شغالة من غيرها')).toBeVisible();
    await expect(page.getByRole('button', { name: /ابدأ البث/ })).toBeEnabled();
  });
});

test("a phone's browser says where the screen can be shared from", async ({ page }) => {
  await host(page);
  await page.goto('/#/live/new');
  await page.getByRole('button', { name: 'شاشة الجهاز' }).click();
  await expect(page.getByText(/أو من متصفح الكمبيوتر/)).toBeVisible();
  await expect(page.getByRole('button', { name: /ابدأ البث/ })).toBeEnabled();
});

/** The part of ScreenPlugin.java: an encoder that sends pictures, and a tone as samples. */
async function fakeApp(page: Page) {
  await page.addInitScript(() => {
    const listeners = new Map<string, (data: unknown) => void>();
    const w = window as unknown as Record<string, unknown>;
    const base64 = (b: Uint8Array) => {
      let s = '';
      for (const x of b) s += String.fromCharCode(x);
      return btoa(s);
    };
    let timers: number[] = [];
    const app = { starts: 0, stops: 0, turn: (): void => undefined };
    w.app = app;
    const start = () => {
      app.starts++;
      let size = { width: 576, height: 1280 };
      let first = true;
      let n = 0;
      const make = () => {
        first = true;
        const e = new VideoEncoder({
          output: (chunk) => {
            const bytes = new Uint8Array(chunk.byteLength);
            chunk.copyTo(bytes);
            listeners.get('frame')?.({
              data: base64(bytes),
              key: chunk.type === 'key',
              ts: chunk.timestamp,
              ...(first ? { codec: 'vp8' } : {}),
            });
            first = false;
          },
          error: () => undefined,
        });
        e.configure({ codec: 'vp8', ...size, latencyMode: 'realtime' });
        return e;
      };
      let encoder = make();
      app.turn = () => {
        encoder.close();
        size = { width: 1280, height: 576 };
        encoder = make();
        n = 0;
      };
      const canvas = document.createElement('canvas');
      const began = performance.now();
      const draw = () => {
        canvas.width = size.width;
        canvas.height = size.height;
        const g = canvas.getContext('2d');
        if (!g) return;
        g.fillStyle = `hsl(${String((n * 5) % 360)} 80% 50%)`;
        g.fillRect(0, 0, size.width, size.height);
        const frame = new VideoFrame(canvas, { timestamp: (performance.now() - began) * 1000 });
        encoder.encode(frame, { keyFrame: n++ % 50 === 0 });
        frame.close();
      };
      let at = 0;
      const tone = () => {
        const samples = new Int16Array(1920);
        for (let i = 0; i < samples.length; i++)
          samples[i] = Math.sin(((at + i) * 2 * Math.PI * 440) / 48000) * 12000;
        at += samples.length;
        listeners.get('sound')?.({ data: base64(new Uint8Array(samples.buffer)) });
      };
      timers = [window.setInterval(draw, 50), window.setInterval(tone, 40)];
    };
    w.androidBridge = { postMessage: () => undefined };
    w.Capacitor = {
      PluginHeaders: [
        // Where the app keeps the session.
        { name: 'Preferences', methods: [{ name: 'get', rtype: 'promise' }] },
        {
          name: 'ScreenShare',
          methods: [
            { name: 'start', rtype: 'promise' },
            { name: 'stop', rtype: 'promise' },
            { name: 'refresh', rtype: 'promise' },
            { name: 'addListener' },
            { name: 'removeListener' },
          ],
        },
      ],
      nativePromise: (_: string, method: string, o?: { key: string }) => {
        if (method === 'get')
          return Promise.resolve({
            value: localStorage.getItem(`CapacitorStorage.${o?.key ?? ''}`),
          });
        if (method === 'start') {
          start();
          return Promise.resolve({ sound: true });
        }
        if (method === 'stop') {
          app.stops++;
          timers.forEach((x) => {
            clearInterval(x);
          });
        }
        return Promise.resolve();
      },
      nativeCallback: (
        _: string,
        method: string,
        o: { eventName: string },
        fn: (data: unknown) => void,
      ) => {
        if (method === 'addListener') listeners.set(o.eventName, fn);
        return Promise.resolve(o.eventName);
      },
    };
  });
}

test('the Android app sends its own screen, turned too, with the sound of the game', async ({
  page,
}, info) => {
  await host(page);
  await fakeApp(page);
  await page.goto('/#/live/new');
  const room = page.getByRole('region', { name: 'ابدأ بث مباشر' });
  await expect(room.getByRole('button', { name: /ابدأ البث/ })).toBeEnabled();
  await room.getByRole('button', { name: 'شاشة الجهاز' }).click();
  await expect(room.getByRole('button', { name: 'الشاشة والصوت' })).toBeVisible();
  await room.getByRole('button', { name: /ابدأ البث/ }).click();
  await expect(room.getByText('مباشر', { exact: true })).toBeVisible({ timeout: 15_000 });
  await expect.poll(() => sent(page), { timeout: 20_000 }).toBeCloseTo(576 / 1280, 1);
  await room.getByRole('button', { name: 'اقفل الميكروفون' }).click();
  await expect.poll(() => loud(page), { timeout: 20_000 }).toBeGreaterThan(0.05);
  await snap(page, info, '123-live-screen-phone', false);
  await page.evaluate(() => {
    (window as unknown as { app: { turn: () => void } }).app.turn();
  });
  await expect.poll(() => sent(page), { timeout: 20_000 }).toBeCloseTo(1280 / 576, 1);
  await room.getByRole('button', { name: 'أنهي البث' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'أنهي البث' }).click();
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { app: { stops: number } }).app.stops))
    .toBe(1);
});

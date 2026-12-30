import { expect, test, type Page } from '@playwright/test';
import { defaultState, mockApi, signedIn, type MockAd } from './mockApi';

const ad = (n: number, url: string, media_type = ''): MockAd => ({
  id: `0000000${String(n)}-0000-4000-8000-000000000000`,
  url,
  link: '',
  media_type,
  title: `إعلان رابط ${String(n)}`,
  description: '',
  expires_at: null,
});

async function openWith(page: Page, ads: MockAd[]) {
  const state = defaultState();
  state.ads = ads;
  await mockApi(page, state);
  // The players themselves are other sites: answer with an empty page.
  await page.route(
    /youtube-nocookie\.com|facebook\.com|tiktok\.com|instagram\.com|ytimg\.com/,
    (r) => r.fulfill({ status: 200, contentType: 'text/html', body: '<html></html>' }),
  );
  await signedIn(page, state);
  await page.goto('/#/ads');
}

test('video links from YouTube, Facebook, TikTok and Instagram play in their own players', async ({
  page,
}) => {
  await openWith(page, [
    // Saved by the old admin form as an "image": a YouTube mix shared from the app.
    ad(1, 'https://youtube.com/playlist?list=RD9YzG5nVc6sg&playnext=1', 'image'),
    ad(2, 'https://www.facebook.com/shop/videos/123456/'),
    ad(3, 'https://www.tiktok.com/@shop/video/7300000000000000001'),
    ad(4, 'https://www.instagram.com/reel/C0deAbc/'),
    ad(5, 'https://vm.tiktok.com/ZMabc/'),
  ]);
  const slide = (n: number) => page.getByRole('article', { name: `إعلان ${String(n)} من 5` });
  await expect(slide(1).locator('iframe')).toHaveAttribute(
    'src',
    /^https:\/\/www\.youtube-nocookie\.com\/embed\/9YzG5nVc6sg\?/,
  );
  await expect(slide(2).locator('iframe')).toHaveAttribute(
    'src',
    /^https:\/\/www\.facebook\.com\/plugins\/video\.php\?href=/,
  );
  await page.getByRole('button', { name: 'روح للإعلان 3' }).click();
  await expect(slide(3).locator('iframe')).toHaveAttribute(
    'src',
    'https://www.tiktok.com/player/v1/7300000000000000001?music_info=1&description=1&rel=0',
  );
  await expect(slide(4).locator('iframe')).toHaveAttribute(
    'src',
    'https://www.instagram.com/reel/C0deAbc/embed/',
  );
  // A share link that wasn't followed when saved: a card that opens it.
  await expect(slide(5).getByRole('link', { name: /افتحه على تيك توك/ })).toHaveAttribute(
    'href',
    'https://vm.tiktok.com/ZMabc/',
  );
  await expect(page.locator('img[src=""]')).toHaveCount(0);
});

test('the strip is endless: past the last ad comes the first, before the first the last', async ({
  page,
}) => {
  await openWith(page, [
    ad(1, 'https://cdn.e2e.test/ad-1.svg', 'image'),
    ad(2, 'https://cdn.e2e.test/ad-2.svg', 'image'),
    ad(3, 'https://cdn.e2e.test/ad-1.svg', 'image'),
  ]);
  const dot = (n: number) => page.getByRole('button', { name: `روح للإعلان ${String(n)}` });
  const strip = page.locator('section[aria-roledescription="carousel"] > div').first();
  // Which slide position the strip shows (0 = the copy of the last ad before the first).
  const shown = () => strip.evaluate((el) => Math.round(Math.abs(el.scrollLeft) / el.clientWidth));
  await expect(dot(1)).toHaveAttribute('aria-current', 'true');
  await expect.poll(shown).toBe(1);

  // Swipe back from the first ad: the last one, then the strip quietly moves onto the real one.
  await strip.evaluate((el) => {
    el.scrollTo({ left: 0, behavior: 'instant' });
  });
  await expect(dot(3)).toHaveAttribute('aria-current', 'true');
  await expect.poll(shown).toBe(3);

  // Swipe forward from the last ad: the first one again.
  await strip.evaluate((el) => {
    const rtl = getComputedStyle(el).direction === 'rtl';
    el.scrollTo({ left: (rtl ? -1 : 1) * 4 * el.clientWidth, behavior: 'instant' });
  });
  await expect(dot(1)).toHaveAttribute('aria-current', 'true');
  await expect.poll(shown).toBe(1);
});

test('YouTube starts by itself, the next ad follows when it ends, and blocked videos show a card', async ({
  page,
}) => {
  const state = defaultState();
  state.ads = [
    ad(1, 'https://youtu.be/dQw4w9WgXcQ'),
    // The owner turned off playing on other sites.
    ad(2, 'https://youtu.be/BADBADBAD01'),
    ad(3, 'https://cdn.e2e.test/ad-1.svg', 'image'),
  ];
  await mockApi(page, state);
  // A stand-in for the YouTube player that speaks its postMessage protocol.
  await page.route(/youtube-nocookie\.com\/embed\//, (r) =>
    r.fulfill({
      status: 200,
      contentType: 'text/html',
      body: `<script>
        const bad = location.pathname.endsWith('BADBADBAD01');
        const say = (m) => parent.postMessage(JSON.stringify(m), '*');
        addEventListener('message', (e) => {
          let d; try { d = JSON.parse(e.data); } catch { return; }
          if (d.event === 'listening') say(bad ? { event: 'onError', info: 150 } : { event: 'onReady' });
          if (d.event === 'command' && d.func === 'playVideo') {
            say({ event: 'onStateChange', info: 1 });
            setTimeout(() => say({ event: 'onStateChange', info: 0 }), 1500);
          }
        });
      </script>`,
    }),
  );
  await page.route(/ytimg\.com/, (r) => r.fulfill({ status: 404, body: '' }));
  await signedIn(page, state);
  await page.goto('/#/ads');
  const dot = (n: number) => page.getByRole('button', { name: `روح للإعلان ${String(n)}` });
  const slide = (n: number) => page.getByRole('article', { name: `إعلان ${String(n)} من 3` });

  // Playing: the 7-second timer stops and the strip waits for the end of the video.
  await expect(slide(1).locator('.fw-ad-progress')).toHaveCSS('animation-play-state', 'paused');
  await expect(dot(1)).toHaveAttribute('aria-current', 'true');
  await expect(dot(2)).toHaveAttribute('aria-current', 'true', { timeout: 5000 });
  await expect(slide(2).getByRole('link', { name: /افتحه على يوتيوب/ })).toHaveAttribute(
    'href',
    'https://youtu.be/BADBADBAD01',
  );
  await expect(slide(2).locator('iframe')).toHaveCount(0);
});

test('the link button takes its platform colour: Facebook blue, YouTube red, a shop stays neutral', async ({
  page,
}) => {
  await openWith(page, [
    { ...ad(1, 'https://cdn.e2e.test/ad-1.svg', 'image'), link: 'https://www.facebook.com/page' },
    { ...ad(2, 'https://cdn.e2e.test/ad-2.svg', 'image'), link: 'https://www.youtube.com/@x' },
    { ...ad(3, 'https://cdn.e2e.test/ad-1.svg', 'image'), link: 'https://www.noon.com/offer' },
  ]);
  const color = (name: string) =>
    page
      .getByRole('link', { name, exact: true })
      .first()
      .evaluate((el) => getComputedStyle(el).backgroundColor);
  await expect(page.getByRole('link', { name: 'فيسبوك', exact: true }).first()).toBeAttached();
  expect(await color('فيسبوك')).toBe('rgb(21, 101, 216)');
  expect(await color('يوتيوب')).toBe('rgb(204, 0, 0)');
  expect(await color('المتجر')).not.toBe('rgb(21, 101, 216)');
});

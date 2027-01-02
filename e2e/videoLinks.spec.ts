import { expect, test, type Page } from '@playwright/test';
import { expectAccessible, expectNoHorizontalScroll, snap } from './helpers';
import { defaultState, mockApi, signedIn } from './mockApi';

const TIKTOK = 'https://www.tiktok.com/@koshary/video/7300000000000000001';
const PICTURE = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 9 16"><rect width="9" height="16" fill="#2b7d6e"/><circle cx="4.5" cy="6" r="2" fill="#fff3c9"/></svg>`;

/** The site's answers and the players, without the internet. */
async function sites(page: Page) {
  const played: string[] = [];
  await page.route('**/api/link/info?*', (route) => {
    const link = new URL(route.request().url()).searchParams.get('url') ?? '';
    const info = link.includes('tiktok')
      ? {
          url: `${TIKTOK}?_r=1`,
          title: 'طريقة الكشري المصري',
          by: 'koshary',
          thumb: 'https://thumbs.e2e.test/a.svg',
          playable: true,
        }
      : { url: link, title: '', by: '', thumb: '', playable: !link.includes('AAAAAAAAAAA') };
    return route.fulfill({ json: info });
  });
  await page.route('https://thumbs.e2e.test/**', (route) =>
    route.fulfill({ contentType: 'image/svg+xml', body: PICTURE }),
  );
  await page.route('https://i.ytimg.com/**', (route) =>
    route.fulfill({ contentType: 'image/svg+xml', body: PICTURE }),
  );
  await page.route(
    /^https:\/\/www\.(tiktok|facebook|youtube-nocookie|instagram)\.com\//,
    (route) => {
      played.push(route.request().url());
      return route.fulfill({ contentType: 'text/html', body: '<body style="background:#123">' });
    },
  );
  return played;
}

test('a TikTok link pasted among the words: the post shows the video and plays it there', async ({
  page,
}, info) => {
  const state = defaultState();
  await mockApi(page, state);
  const played = await sites(page);
  await signedIn(page, state);
  await page.goto('/#/khawater');
  await page.getByRole('button', { name: /بتفكر في إيه/ }).click();
  const box = page.getByRole('dialog', { name: 'خاطرة جديدة' });
  await box
    .getByRole('textbox', { name: 'الخاطرة' })
    .fill('الوصفة دي تحفة https://vm.tiktok.com/ZMabc/');
  await expect(box.getByText('طريقة الكشري المصري')).toBeVisible();
  await expect(box.getByRole('textbox', { name: 'الخاطرة' })).toHaveValue('الوصفة دي تحفة');
  // One thing in a post: no photo or colour with the video.
  await expect(box.getByRole('button', { name: '📷 ضيف صورة' })).toHaveCount(0);
  await expectNoHorizontalScroll(page);
  await snap(page, info, '100-link-composer');
  await expectAccessible(page);
  await box.getByRole('button', { name: 'انشر' }).click();

  const post = page.getByRole('article').filter({ hasText: 'الوصفة دي تحفة' });
  await expect(post.getByText('koshary')).toBeVisible();
  const sent = state.calls.find((c) => c.fn === 'post_create_link')?.args;
  expect(sent?.p_link).toBe('https://vm.tiktok.com/ZMabc/');
  await post.scrollIntoViewIfNeeded();
  await snap(page, info, '101-link-post');
  await expectAccessible(page);
  // Nothing of TikTok is loaded before the tap.
  expect(played).toEqual([]);
  await post.getByRole('button', { name: 'شغّل الفيديو من تيك توك' }).click();
  await expect(post.locator('iframe')).toHaveAttribute(
    'src',
    /^https:\/\/www\.tiktok\.com\/player\/v1\/7300000000000000001\?.*autoplay=1$/,
  );
  // Scrolled away: the player goes, and its sound.
  await page.evaluate(() => {
    window.scrollTo(0, document.body.scrollHeight);
  });
  await expect(post.locator('iframe')).toHaveCount(0);
});

test('«🔗 لينك»: other addresses are refused; a video that plays only on its site is a card', async ({
  page,
}, info) => {
  const state = defaultState();
  await mockApi(page, state);
  await sites(page);
  await signedIn(page, state);
  await page.goto('/#/khawater');
  await page.getByRole('button', { name: /بتفكر في إيه/ }).click();
  const box = page.getByRole('dialog', { name: 'خاطرة جديدة' });
  await box.getByRole('button', { name: 'ضيف لينك فيديو' }).click();
  const field = box.getByRole('textbox', { name: 'الصق لينك الفيديو' });
  await field.fill('https://example.com/video.html');
  await expect(box.getByRole('alert')).toContainText('اللينك ده مش لفيديو');
  await snap(page, info, '102-link-field');
  await expectAccessible(page);
  await field.fill('');
  await field.fill('https://youtu.be/AAAAAAAAAAA?si=who');
  await expect(box.getByText(/مابيشتغلش بره يوتيوب/)).toBeVisible();
  await snap(page, info, '103-link-card');
  // Taken off, another one put, and no words are needed.
  await box.getByRole('button', { name: 'شيل الفيديو' }).click();
  await expect(box.getByRole('button', { name: 'انشر' })).toBeDisabled();
  await box.getByRole('button', { name: 'ضيف لينك فيديو' }).click();
  await field.fill('https://www.facebook.com/reel/987654321/?mibextid=zz');
  await box.getByRole('button', { name: 'انشر' }).click();
  await expect(page.getByText('اتنشرت ✓')).toBeVisible();
  expect(state.calls.find((c) => c.fn === 'post_create_link')?.args.p_link).toBe(
    'https://www.facebook.com/reel/987654321/',
  );
  const post = page.getByRole('article').filter({ hasText: 'فيديو من فيسبوك' });
  await post.getByRole('button', { name: 'شغّل الفيديو من فيسبوك' }).click();
  await expect(post.locator('iframe')).toHaveAttribute(
    'src',
    /plugins\/video\.php\?href=.*987654321/,
  );
});

const SHARED = `/?${new URLSearchParams({
  share_title: 'TikTok',
  share_text: 'Check out this video! https://vm.tiktok.com/ZMabc/',
}).toString()}`;

test('shared from another app: «شارك في فيد» opens with the video, once', async ({
  page,
}, info) => {
  const state = defaultState();
  await mockApi(page, state);
  await sites(page);
  await signedIn(page, state);
  await page.goto(SHARED);
  const box = page.getByRole('dialog', { name: 'شارك في فيد' });
  await expect(box.getByText('طريقة الكشري المصري')).toBeVisible();
  // The other app's own words are not the member's.
  await expect(box.getByRole('textbox', { name: 'الخاطرة' })).toHaveValue('');
  await snap(page, info, '104-link-shared');
  await box.getByRole('button', { name: 'انشر' }).click();
  await expect(page.getByRole('article').filter({ hasText: 'koshary' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'خواطر اليوم' })).toBeAttached();
  await expect(box).toHaveCount(0);
});

test('shared by a visitor: signing in comes first', async ({ page }) => {
  const state = defaultState();
  await mockApi(page, state);
  await sites(page);
  await page.goto(SHARED);
  await expect(page.getByRole('dialog').first()).toBeVisible();
  await expect(page.getByRole('dialog', { name: 'شارك في فيد' })).toHaveCount(0);
});

import { expect, test, type Page } from '@playwright/test';
import { expectAccessible, expectNoHorizontalScroll, snap } from './helpers';
import { adminSignedIn, mockAdmin } from './mockAdmin';
import { API, defaultState, mockApi, signedIn, type MockState, type MockStory } from './mockApi';

const media = (name: string) => `${API}/storage/v1/object/public/ads/members/${name}.webp`;

function withStories(state: MockState): MockState {
  const sara = { id: 'p-7', name: 'سارة حسن', avatar: '' };
  const omar = { id: 'p-8', name: 'عمر خالد', avatar: '' };
  const stories: MockStory[] = [
    // Omar's: already seen, so after Sara's even though it is newer.
    { id: 's-o1', author: omar, type: 'image', url: media('o1'), caption: '', seen: true, ago: 5 },
    {
      id: 's-s1',
      author: sara,
      type: 'image',
      url: media('s1'),
      caption: 'صباح الفل',
      seen: true,
      ago: 90,
    },
    {
      id: 's-s2',
      author: sara,
      type: 'image',
      url: media('s2'),
      caption: 'من الشغل',
      seen: false,
      ago: 30,
    },
  ];
  state.stories = stories;
  return state;
}

async function picture(page: Page, w: number, h: number): Promise<Buffer> {
  const url = await page.evaluate(
    ([width, height]) => {
      const c = document.createElement('canvas');
      c.width = width;
      c.height = height;
      const ctx = c.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#e4572e';
        ctx.fillRect(0, 0, width, height);
      }
      return c.toDataURL('image/png');
    },
    [w, h],
  );
  return Buffer.from(url.split(',')[1] ?? '', 'base64');
}

test('«حالات»: tall cards right under the feed tabs, unseen first, swiped sideways', async ({
  page,
}, info) => {
  const state = withStories(defaultState());
  await mockApi(page, state);
  await signedIn(page, state);
  await page.goto('/#/khawater');

  const row = page.getByRole('region', { name: 'حالات' });
  await expect(row.getByRole('button', { name: 'أضف حالة' })).toBeVisible();
  const cards = row.getByRole('listitem');
  await expect(cards).toHaveCount(3);
  await expect(cards.nth(1).getByRole('button')).toHaveAccessibleName('حالات سارة حسن (2)، جديدة');
  await expect(cards.nth(2).getByRole('button')).toHaveAccessibleName('حالات عمر خالد (1)');

  // Directly under «الكل / اللي بتابعهم», above the posts; tall, not small.
  const tabs = await page.getByRole('toolbar', { name: /خواطر/ }).boundingBox();
  const box = await row.boundingBox();
  const card = await cards.nth(1).getByRole('button').boundingBox();
  const firstPost = await page.getByRole('article').first().boundingBox();
  expect(Math.abs((box?.y ?? 0) - ((tabs?.y ?? 0) + (tabs?.height ?? 0)))).toBeLessThan(2);
  expect((firstPost?.y ?? 0) >= (box?.y ?? 0) + (box?.height ?? 0) - 1).toBe(true);
  expect(card?.height ?? 0).toBeGreaterThan(170);
  expect((card?.height ?? 0) / (card?.width ?? 1)).toBeGreaterThan(1.6);
  await expectNoHorizontalScroll(page);
  await snap(page, info, '90-khawater-stories-row', false);
  await expectAccessible(page);
});

test("open a member's stories: starts at the first unseen, «شافها», next, back, close", async ({
  page,
}, info) => {
  const state = withStories(defaultState());
  await mockApi(page, state);
  await signedIn(page, state);
  await page.goto('/#/khawater');

  await page.getByRole('button', { name: /حالات سارة حسن/ }).click();
  const viewer = page.getByRole('dialog', { name: 'حالة سارة حسن' });
  // Her first one was seen already: it opens on the second.
  await expect(viewer.getByText('من الشغل')).toBeVisible();
  await expect
    .poll(() => state.calls.some((c) => c.fn === 'story_seen' && c.args.p_story === 's-s2'))
    .toBe(true);
  await snap(page, info, '91-khawater-story-viewer', false);
  await expectAccessible(page);

  await viewer.getByRole('button', { name: 'الحالة اللي قبلها' }).click();
  await expect(viewer.getByText('صباح الفل')).toBeVisible();
  await viewer.getByRole('button', { name: 'الحالة اللي بعدها' }).click();
  await expect(viewer.getByText('من الشغل')).toBeVisible();
  // The last of Sara's: the next member comes on.
  await viewer.getByRole('button', { name: 'الحالة اللي بعدها' }).click();
  await expect(page.getByRole('dialog', { name: 'حالة عمر خالد' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'حالات سارة حسن (2)' })).toBeVisible();
});

test('a photo story: picked, posted, first in the row; who saw it, then delete', async ({
  page,
}) => {
  const state = withStories(defaultState());
  await mockApi(page, state);
  await signedIn(page, state);
  await page.goto('/#/khawater');

  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'أضف حالة' }).click();
  await (
    await chooser
  ).setFiles({
    name: 'big.png',
    mimeType: 'image/png',
    buffer: await picture(page, 2160, 3840),
  });
  const sheet = page.getByRole('dialog', { name: 'حالة جديدة' });
  await expect(sheet.getByRole('img', { name: 'شكل الحالة' })).toBeVisible();
  await sheet.getByRole('textbox', { name: /اكتب كلمة/ }).fill('أول حالة ليا 🎉');
  await sheet.getByRole('button', { name: 'نزّل الحالة' }).click();
  await expect(page.getByText('نزلت حالتك ✓')).toBeVisible();

  const created = state.calls.find((c) => c.fn === 'story_create');
  expect(created?.args.p_type).toBe('image');
  expect(created?.args.p_w).toBe(1080);
  expect(created?.args.p_h).toBe(1920);
  expect(created?.args.p_caption).toBe('أول حالة ليا 🎉');
  expect(state.uploads.at(-1)).toMatch(/^members\/[0-9a-f-]{36}\.(webp|jpg)$/);

  const mine = page.getByRole('region', { name: 'حالات' }).getByRole('listitem').nth(1);
  await expect(mine.getByRole('button')).toHaveAccessibleName('حالتك (1)');
  const posted = state.stories.at(-1);
  if (posted) posted.viewers = ['هالة محمود', 'كريم سامي'];
  await page.reload();
  await page.getByRole('button', { name: 'حالتك (1)' }).click();
  const viewer = page.getByRole('dialog', { name: 'حالتك', exact: true });
  await expect(viewer.getByText('أول حالة ليا 🎉')).toBeVisible();
  await viewer.getByRole('button', { name: '👁 2 شافوها' }).click();
  const who = page.getByRole('dialog', { name: 'مين شاف حالتك' });
  await expect(who.getByText('هالة محمود')).toBeVisible();
  await expect(who.getByText('كريم سامي')).toBeVisible();
  await who.getByRole('button', { name: 'اقفل' }).click();

  await viewer.getByRole('button', { name: /امسح الحالة/ }).click();
  await page
    .getByRole('dialog', { name: 'تمسح الحالة دي؟' })
    .getByRole('button', { name: 'امسح الحالة' })
    .click();
  await expect(page.getByText('اتمسحت ✓')).toBeVisible();
  await expect(page.getByRole('button', { name: /^حالتك \(/ })).toHaveCount(0);
  expect(state.stories.some((s) => s.author.id === state.member.phone)).toBe(false);
});

test("report someone's story: it leaves my row", async ({ page }) => {
  const state = withStories(defaultState());
  await mockApi(page, state);
  await signedIn(page, state);
  await page.goto('/#/khawater');
  await page.getByRole('button', { name: /حالات عمر خالد/ }).click();
  const viewer = page.getByRole('dialog', { name: 'حالة عمر خالد' });
  await viewer.getByRole('button', { name: /إبلاغ/ }).click();
  await page
    .getByRole('dialog', { name: 'بتبلّغ عن الحالة دي ليه؟' })
    .getByRole('button', { name: 'إعلان أو سبام' })
    .click();
  await expect(page.getByText('وصلنا بلاغك، شكرًا ✓')).toBeVisible();
  await expect(page.getByRole('button', { name: /حالات عمر خالد/ })).toHaveCount(0);
  const report = state.calls.find((c) => c.fn === 'story_report');
  expect(report?.args).toMatchObject({ p_story: 's-o1', p_reason: 'spam' });
});

test('«خواطري» has no stories row', async ({ page }) => {
  const state = withStories(defaultState());
  await mockApi(page, state);
  await signedIn(page, state);
  await page.goto('/#/khawater');
  await expect(page.getByRole('region', { name: 'حالات' })).toBeVisible();
  await page.getByRole('button', { name: 'خواطري' }).click();
  await expect(page.getByRole('region', { name: 'حالات' })).toHaveCount(0);
});

test('admin: reported stories, hide and bring back', async ({ page }) => {
  await mockApi(page);
  const state = await mockAdmin(page);
  await adminSignedIn(page);
  await page.goto('/#/admin/khawater');
  await page.getByRole('button', { name: '📸 الحالات' }).click();
  const section = page.getByRole('region', { name: 'الحالات' });
  await expect(section.getByText('اشتري من هنا 💰')).toBeVisible();
  await expect(section.getByText('صباح الخير 🌞')).toHaveCount(0);
  await section.getByRole('button', { name: 'رجّعها' }).click();
  await expect.poll(() => state.hiddenStories).toEqual([]);
  await section.getByRole('button', { name: 'آخر يومين' }).click();
  await expect(section.getByText('صباح الخير 🌞')).toBeVisible();
  await section.getByRole('button', { name: 'اخفيها' }).last().click();
  await expect.poll(() => state.hiddenStories).toEqual(['story-8']);
  await expectAccessible(page);
});

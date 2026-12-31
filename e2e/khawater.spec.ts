import { expect, test, type Page } from '@playwright/test';
import { expectAccessible, expectNoHorizontalScroll, snap } from './helpers';
import { adminSignedIn, mockAdmin } from './mockAdmin';
import { STATIONS } from '../src/features/khawater/radio/stations';
import { defaultState, mockApi, quiet, signedIn } from './mockApi';

test('«خواطر»: the feed, reactions and «شاهدها»', async ({ page }, info) => {
  const state = defaultState();
  await mockApi(page, state);
  await signedIn(page, state);
  // The app opens here.
  await page.goto('/');
  await expect(page).toHaveURL(/#\/khawater$/);
  await expect(page.getByRole('heading', { name: 'خواطر اليوم' })).toBeAttached();
  const post = page.getByRole('article', { name: 'خاطرة هالة محمود' });
  await expect(post.getByText('الصبح بدري وكوباية شاي')).toBeVisible();
  // «الكل» shows public posts only: my private note is under «خواطري» (my photo).
  await expect(page.getByText('حاجات عايزة أعملها')).toHaveCount(0);

  // Tap = 👍, hold (or right-click) = pick one of six; one reaction per member.
  await post.getByRole('button', { name: 'أعجبني', exact: true }).click();
  await expect(post.getByRole('button', { name: 'أعجبني', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect.poll(() => state.posts[0]?.reactions.me).toBe('like');
  await post.getByRole('button', { name: 'أعجبني', exact: true }).click({ button: 'right' });
  await page
    .getByRole('toolbar', { name: 'اختار تفاعل' })
    .getByRole('button', { name: 'ضحكتني' })
    .click();
  await expect.poll(() => state.posts[0]?.reactions.me).toBe('haha');
  await expect(post.getByRole('button', { name: 'ضحكتني', exact: true })).toBeVisible();
  // «شاهدها» on the stats line is enough: no «قرأت» button.
  await expect(post.getByRole('button', { name: 'قرأت' })).toHaveCount(0);
  await expect(post.getByText('25 شاهدها')).toBeVisible();
  // The stats line: who reacted, by kind.
  await post.getByRole('button', { name: /إنت و2 غيرك/ }).click();
  const stats = page.getByRole('dialog', { name: 'التفاعلات' });
  await expect(stats.getByRole('tab', { name: 'الكل 3' })).toBeVisible();
  await stats.getByRole('tab', { name: '❤️ 1' }).click();
  await expect(stats.getByText('سعيد حسن')).toBeVisible();
  await expect(stats.getByText('كريم سامي')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expectNoHorizontalScroll(page);
  await snap(page, info, '80-khawater');
  await expectAccessible(page);

  // No «خواطري» button in the bar: my photo opens it, with my posts for me only too.
  await page.getByRole('link', { name: 'خواطري', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'خواطري' })).toBeVisible();
  await expect(page.getByText('حاجات عايزة أعملها')).toBeVisible();
  await page.getByRole('link', { name: 'كل الخواطر' }).click();
  await expect(page.getByText('حاجات عايزة أعملها')).toHaveCount(0);
});

test('write a short post on a 🎲 colour card, tidy it and keep it for me only', async ({
  page,
}, info) => {
  const state = defaultState();
  await mockApi(page, state);
  await signedIn(page, state);
  await page.goto('/#/khawater');
  await page.getByRole('button', { name: 'بتفكر في إيه يا منى؟' }).click();
  const sheet = page.getByRole('dialog', { name: 'خاطرة جديدة' });
  await sheet.getByRole('textbox', { name: 'الخاطرة' }).fill('النهارده   حلووووو جداااا !!!!!');
  await sheet.getByRole('button', { name: '🧹 نضّفها' }).click();
  await expect(sheet.getByRole('textbox', { name: 'الخاطرة' })).toHaveValue(
    'النهارده حلووو جدااا!!',
  );
  // Only 🎲 and «Aa»: no row of ready colours.
  await expect(sheet.getByRole('radiogroup', { name: 'الخلفيات' })).toHaveCount(0);
  await expect(sheet.getByRole('button', { name: 'من غير خلفية' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await sheet.getByRole('button', { name: '🎲 لون عشوائي' }).click();
  await expect(sheet.getByRole('button', { name: 'من غير خلفية' })).toHaveAttribute(
    'aria-pressed',
    'false',
  );
  await sheet.getByRole('radio', { name: '🔒 ليّا بس' }).click();
  await sheet.getByRole('button', { name: 'حاسس بإيه؟' }).click();
  await sheet.getByRole('radio', { name: '😊 مبسوط' }).click();
  await snap(page, info, '81-khawater-composer', false);
  await expectAccessible(page);
  await sheet.getByRole('button', { name: 'انشر' }).click();
  await expect.poll(() => state.posts[0]?.body).toBe('النهارده حلووو جدااا!!');
  expect(state.posts[0]?.visibility).toBe('private');
  expect(state.posts[0]?.mood).toBe('happy');
  expect(state.posts[0]?.bg).toMatch(/^#[0-9a-f]{6},#[0-9a-f]{6}$/);
});

/** The numbers turn to «سؤال النهارده» by themselves; a tap turns them at once. */
async function showQuestion(page: Page) {
  await page.getByRole('button', { name: /أونلاين دلوقتي/ }).click();
  return page.getByRole('region', { name: 'سؤال النهارده' });
}

test('«الرئيسية»: tabs order, who is here turning to the question, and the three buttons', async ({
  page,
}, info) => {
  const state = defaultState();
  state.homeFaces = ['أحمد', 'هبة', 'كريم', 'سارة', 'يوسف'].map((name, i) => ({
    kind: 'online' as const,
    id: `on-${String(i)}`,
    name,
    avatar: '',
    post: null,
  }));
  await mockApi(page, state);
  await signedIn(page, state);
  await page.goto('/');
  const tabs = page.getByRole('navigation', { name: 'التنقل الرئيسي' });
  await expect(tabs.getByRole('link')).toHaveText([/الرئيسية/, /إعلانات/, /شجرتي/, /الجوايز/]);
  await expect(page.getByRole('heading', { name: 'فيد واستفيد' })).toHaveCount(0);
  await expect(page.getByText('أهلاً منى، رصيدك')).toBeVisible();

  const here = page.getByRole('button', { name: /أونلاين دلوقتي/ });
  await expect(here).toContainText('7 أونلاين دلوقتي');
  await expect(here).toContainText(/999.* عضو، .*855.* مسجّل، .*1.2k.* زائر/);
  const bar = page.getByRole('toolbar', { name: 'أزرار الرئيسية' });
  await expect(bar.getByRole('link', { name: 'الميزانية' })).toContainText('2,270');
  await expect(bar.getByRole('link', { name: 'الإشعارات (2 جديد)' })).toBeVisible();
  await expect(bar.getByRole('link', { name: 'إذاعاتي' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'ميلادي' })).toBeVisible();
  await expectNoHorizontalScroll(page);
  await expectAccessible(page);
  await snap(page, info, '140-home', false);

  const question = await showQuestion(page);
  const answer = question.getByRole('button', { name: 'جاوب ‹' });
  await expect(answer).toBeVisible();
  await page.waitForTimeout(1600);
  await snap(page, info, '141-home-question', false);
  await expectAccessible(page);

  // «إعلانات»: no balance row, no «الجوايز» button; the usual green header.
  await tabs.getByRole('link', { name: 'إعلانات' }).click();
  await expect(page).toHaveURL(/#\/ads$/);
  await expect(page.getByRole('heading', { name: 'فيد واستفيد' })).toBeVisible();
  await expect(page.locator('#ads-title')).toBeAttached();
  await expect(page.getByText('أهلاً منى، رصيدك')).toHaveCount(0);
  await expect(page.getByRole('button', { name: '🎁 الجوايز' })).toHaveCount(0);
  await snap(page, info, '142-ads', false);
});

test('a visitor who has not signed in opens on the ads', async ({ page }) => {
  await mockApi(page);
  await page.goto('/');
  await expect(page.locator('#ads-title')).toBeAttached();
});

test('the colour, mood and photo tools show once the writing box opens', async ({ page }) => {
  const state = defaultState();
  await mockApi(page, state);
  await signedIn(page, state);
  await page.goto('/#/khawater');
  // The page itself keeps only the writing box: no quick buttons under it.
  await expect(page.getByRole('button', { name: '🎨 خلفية ملونة' })).toHaveCount(0);
  await expect(page.getByLabel('📷 صورة')).toHaveCount(0);
  await page.getByRole('button', { name: /بتفكر في إيه/ }).click();
  const sheet = page.getByRole('dialog', { name: 'خاطرة جديدة' });
  await expect(sheet.getByRole('button', { name: 'حاسس بإيه؟' })).toBeVisible();
  await expect(sheet.getByRole('button', { name: '📷 ضيف صورة' })).toBeVisible();
  await sheet.getByRole('button', { name: '🎲 لون عشوائي' }).click();
  await sheet.getByRole('textbox', { name: 'الخاطرة' }).fill('صباح الفل');
  await sheet.getByRole('button', { name: 'انشر' }).click();
  await expect.poll(() => state.posts[0]?.bg).toMatch(/^#[0-9a-f]{6},#[0-9a-f]{6}$/);
});

/** A picture made in the page: `w`×`h` PNG. */
async function picture(page: Page, w: number, h: number): Promise<Buffer> {
  const url = await page.evaluate(
    ([width, height]) => {
      const c = document.createElement('canvas');
      c.width = width;
      c.height = height;
      const ctx = c.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#3a7bd5';
        ctx.fillRect(0, 0, width, height);
      }
      return c.toDataURL('image/png');
    },
    [w, h],
  );
  return Buffer.from(url.split(',')[1] ?? '', 'base64');
}

test('a photo post: kept whole, in the feed frame, published at once, opens big', async ({
  page,
}, info) => {
  const state = defaultState();
  await mockApi(page, state);
  await signedIn(page, state);
  await page.goto('/#/khawater');
  // A tall phone photo (9:16) is kept whole; the feed shows it whole in a 4:5 frame.
  const buffer = await picture(page, 1080, 1920);
  await page.getByRole('button', { name: /بتفكر في إيه/ }).click();
  const sheet = page.getByRole('dialog', { name: 'خاطرة جديدة' });
  const chooser = page.waitForEvent('filechooser');
  await sheet.getByRole('button', { name: '📷 ضيف صورة' }).click();
  await (await chooser).setFiles({ name: 'tall.png', mimeType: 'image/png', buffer });
  await expect(sheet.getByRole('img', { name: 'الصورة اللي هتتنشر' })).toBeVisible();
  // No colour card with a photo.
  await expect(sheet.getByRole('button', { name: '🎲 لون عشوائي' })).toHaveCount(0);
  await sheet.getByRole('textbox', { name: 'الخاطرة' }).fill('من البلكونة ☕');
  await snap(page, info, '83-khawater-photo-composer', false);
  await expectAccessible(page);
  await sheet.getByRole('button', { name: 'انشر' }).click();

  await expect.poll(() => state.posts[0]?.image?.h).toBe(1920);
  expect(state.posts[0]?.image?.w).toBe(1080);
  expect(state.posts[0]?.body).toBe('من البلكونة ☕');
  expect(state.posts[0]?.image?.url).toMatch(/\/ads\/members\/[0-9a-f-]{36}\.jpg$/);
  expect(state.uploads.at(-1)).toMatch(/^members\/[0-9a-f-]{36}\.jpg$/);

  const photo = page.getByRole('button', { name: 'افتح صورة منى علي' });
  await expect(photo).toBeVisible();
  const box = await photo.boundingBox();
  expect((box?.width ?? 0) / (box?.height ?? 1)).toBeCloseTo(0.8, 1);
  await expectNoHorizontalScroll(page);
  await photo.click();
  const big = page.getByRole('dialog', { name: 'صورة منى علي' });
  await expect(big.getByRole('img', { name: 'صورة منى علي' })).toBeVisible();
  await big.getByRole('button', { name: 'اقفل' }).click();
  await expect(big).toHaveCount(0);
});

test('«✨ صورة بالذكاء الاصطناعي»: draw one for the post, change it, 3 a day', async ({
  page,
}, info) => {
  const state = defaultState();
  await mockApi(page, state);
  await signedIn(page, state);
  const asked: string[] = [];
  const drawn = await picture(page, 832, 1040);
  await page.route('https://fed.e2e.test/api/ai/image', async (route) => {
    asked.push(route.request().postDataBuffer()?.toString('utf8') ?? '');
    await new Promise((r) => setTimeout(r, 400));
    return route.fulfill({ status: 200, contentType: 'image/jpeg', body: drawn });
  });
  await page.goto('/#/khawater');
  await page.getByRole('button', { name: 'بتفكر في إيه يا منى؟' }).click();
  const sheet = page.getByRole('dialog', { name: 'خاطرة جديدة' });
  await sheet.getByRole('textbox', { name: 'الخاطرة' }).fill('صباح الخير يا جماعة');

  // ✨ next to 📷: the words so far are the starting description.
  await sheet.getByRole('button', { name: 'صورة بالذكاء الاصطناعي' }).click();
  const ai = page.getByRole('dialog', { name: '✨ صورة بالذكاء الاصطناعي' });
  const words = ai.getByRole('textbox', { name: 'اوصف الصورة اللي في بالك' });
  await expect(words).toHaveValue('صباح الخير يا جماعة');
  await expect(ai.getByText('فاضلك 3 من 3 النهارده')).toBeVisible();
  await words.fill('فنجان قهوة على شباك وقت المطر');
  await ai.getByRole('radio', { name: '🎨 ألوان مائية' }).click();
  await snap(page, info, '86-khawater-ai-picture', false);
  await expectAccessible(page);
  await ai.getByRole('button', { name: 'ارسم الصورة' }).click();
  await expect(ai.getByRole('status')).toHaveText(/بنرسم صورتك/);

  // It lands in the post like a picked photo, in the feed's shape.
  await expect(ai).toHaveCount(0);
  await expect(sheet.getByRole('img', { name: 'الصورة اللي هتتنشر' })).toBeVisible();
  await expect(page.getByText('الصورة جاهزة ✨ فاضلك 2 النهارده')).toBeVisible();
  expect(asked[0]).toContain('فنجان قهوة على شباك وقت المطر');
  expect(asked[0]).toContain('ألوان مائية');
  expect(asked[0]).toMatch(/name="ticket"\r\n\r\n[0-9a-f-]{36}/);
  expect(asked[0]).not.toContain('name="image"');

  // ✨ عدّلها: the photo goes along with what to change.
  await sheet.getByRole('button', { name: 'عدّل الصورة بالذكاء الاصطناعي' }).click();
  const change = page.getByRole('dialog', { name: '✨ عدّل الصورة' });
  await expect(change.getByText('فاضلك 2 من 3 النهارده')).toBeVisible();
  await expect(change.getByRole('radio')).toHaveCount(0);
  await change.getByRole('textbox', { name: 'عايز تغيّر إيه في الصورة؟' }).fill('خليها بالليل');
  await change.getByRole('button', { name: 'عدّل الصورة' }).click();
  await expect(change).toHaveCount(0);
  expect(asked[1]).toContain('خليها بالليل');
  expect(asked[1]).toContain('name="image"');

  await sheet.getByRole('button', { name: 'انشر' }).click();
  // Drawn at 832×1040: the feed's 4:5, kept as it is.
  await expect.poll(() => state.posts[0]?.image?.h).toBe(1040);
  expect(state.posts[0]?.image?.w).toBe(832);

  // The 3 of the day are used up: it says so, and waits for tomorrow.
  state.aiLeft = 0;
  await page.getByRole('button', { name: 'بتفكر في إيه يا منى؟' }).click();
  await sheet.getByRole('button', { name: 'صورة بالذكاء الاصطناعي' }).click();
  await expect(ai.getByText('خلصت صورك النهارده، استنى لبكرة')).toBeVisible();
  await expect(ai.getByRole('button', { name: 'ارسم الصورة' })).toBeDisabled();
});

test('«✨»: a description that is not fit for the app is refused', async ({ page }) => {
  const state = defaultState();
  await mockApi(page, state);
  await signedIn(page, state);
  await page.route('https://fed.e2e.test/api/ai/image', (route) =>
    route.fulfill({
      status: 422,
      contentType: 'application/json',
      body: JSON.stringify({ error: 'مينفعش نعمل الصورة دي، جرّب وصف تاني' }),
    }),
  );
  await page.goto('/#/khawater');
  await page.getByRole('button', { name: 'بتفكر في إيه يا منى؟' }).click();
  const sheet = page.getByRole('dialog', { name: 'خاطرة جديدة' });
  await sheet.getByRole('button', { name: 'صورة بالذكاء الاصطناعي' }).click();
  const ai = page.getByRole('dialog', { name: '✨ صورة بالذكاء الاصطناعي' });
  await ai.getByRole('textbox', { name: 'اوصف الصورة اللي في بالك' }).fill('حاجة مش لايقة');
  await ai.getByRole('button', { name: 'ارسم الصورة' }).click();
  await expect(page.getByText('مينفعش نعمل الصورة دي، جرّب وصف تاني')).toBeVisible();
  // Still open, to try other words; no picture in the post.
  await expect(ai).toBeVisible();
  await expect(sheet.getByRole('img', { name: 'الصورة اللي هتتنشر' })).toHaveCount(0);
});

test('a photo with no words, picked inside the composer', async ({ page }) => {
  const state = defaultState();
  await mockApi(page, state);
  await signedIn(page, state);
  await page.goto('/#/khawater');
  await page.getByRole('button', { name: 'بتفكر في إيه يا منى؟' }).click();
  const sheet = page.getByRole('dialog', { name: 'خاطرة جديدة' });
  await expect(sheet.getByRole('button', { name: 'انشر' })).toBeDisabled();
  const chooser = page.waitForEvent('filechooser');
  await sheet.getByRole('button', { name: '📷 ضيف صورة' }).click();
  await (
    await chooser
  ).setFiles({ name: 'wide.png', mimeType: 'image/png', buffer: await picture(page, 2000, 800) });
  await expect(sheet.getByRole('img', { name: 'الصورة اللي هتتنشر' })).toBeVisible();
  // Changed my mind, then picked again.
  await sheet.getByRole('button', { name: 'شيل الصورة' }).click();
  await expect(sheet.getByRole('button', { name: '🎲 لون عشوائي' })).toBeVisible();
  const again = page.waitForEvent('filechooser');
  await sheet.getByRole('button', { name: '📷 ضيف صورة' }).click();
  await (
    await again
  ).setFiles({ name: 'wide.png', mimeType: 'image/png', buffer: await picture(page, 2000, 800) });
  await sheet.getByRole('button', { name: 'انشر' }).click();
  await expect.poll(() => state.posts[0]?.image?.w).toBe(1080);
  expect(state.posts[0]?.image?.h).toBe(432);
  expect(state.posts[0]?.body).toBe('');
  expect(state.posts[0]?.bg).toBeNull();
  expect(state.calls.find((c) => c.fn === 'post_create_v2')).toBeTruthy();
});

test('«مشاركة» sends the post with my personal link; private posts have none', async ({
  page,
}, info) => {
  const state = defaultState();
  const first = state.posts.find((p) => p.id === 'post-1');
  if (first) first.shares = 4;
  await mockApi(page, state);
  await signedIn(page, state);
  // The phone's share sheet.
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: (data: ShareData) => {
        (window as unknown as { shared?: ShareData }).shared = data;
        return Promise.resolve();
      },
    });
  });
  await page.goto('/#/khawater');
  const post = page.getByRole('article', { name: 'خاطرة هالة محمود' });
  await post.getByRole('button', { name: 'مشاركة', exact: true }).click();
  const shared = await page.waitForFunction(
    () => (window as unknown as { shared?: ShareData }).shared,
  );
  const data = (await shared.jsonValue()) as ShareData;
  // /p/<post>: Facebook and WhatsApp see the post itself, not the app's logo.
  expect(data.url).toMatch(/\/p\/post-1\?r=[^&#]+&v=2$/);
  expect(data.text).toContain('الصبح بدري وكوباية شاي');
  expect(data.text).toContain('هالة محمود');
  // The number under the post goes up.
  await post.getByRole('button', { name: '5 مشاركة' }).click();
  // Who shared it, next to who reacted.
  const people = page.getByRole('dialog', { name: 'التفاعلات' });
  await expect(people.getByRole('tab', { name: '5 مشاركة' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(people.getByRole('listitem')).toHaveCount(Math.min(5, state.people.length));
  await people
    .getByRole('button', { name: /مرات المشاركة: 3/ })
    .first()
    .click();
  await expect(people.getByText('واتساب')).toBeVisible();
  await snap(page, info, '88-khawater-sharers', false);
  await expectAccessible(page);
  await people.getByRole('tab', { name: /الكل/ }).click();
  await expect(people.getByRole('listitem')).toHaveCount(2);
  await page.keyboard.press('Escape');
  await expectNoHorizontalScroll(page);

  await page.getByRole('link', { name: 'خواطري', exact: true }).click();
  const mine = page.getByRole('article').filter({ hasText: 'حاجات عايزة أعملها' });
  await expect(mine).toBeVisible();
  await expect(mine.getByRole('button', { name: 'مشاركة' })).toHaveCount(0);
});

test("«رد خاص»: a reply only the comment's writer and the post's writer see", async ({
  page,
}, info) => {
  const state = defaultState();
  await mockApi(page, state);
  await signedIn(page, state);
  await page.goto('/#/khawater');
  const post = page.getByRole('article', { name: 'خاطرة هالة محمود' });
  await post.getByRole('button', { name: 'تعليق', exact: true }).click();
  const panel = post.getByRole('region', { name: 'التعليقات' });
  await panel.getByRole('button', { name: 'رد خاص على سعيد حسن' }).click();
  await expect(panel.getByText('رد خاص على سعيد حسن: هيشوفه هو وكاتب الخاطرة بس')).toBeVisible();
  await panel.getByRole('textbox', { name: 'اكتب تعليق' }).fill('كلمني لما تفضى 🌸');
  await expectNoHorizontalScroll(page);
  await snap(page, info, '84-khawater-private-reply', false);
  await expectAccessible(page);
  await panel.getByRole('button', { name: 'ابعت' }).click();

  await expect(panel.getByText('كلمني لما تفضى 🌸')).toBeVisible();
  const sent = state.calls.find((c) => c.fn === 'post_comment_v2')?.args;
  expect(sent).toMatchObject({ p_parent: 'c-1', p_private: true });
  expect(state.posts[0]?.comments.at(-1)).toMatchObject({ parent: 'c-1', privateTo: 'p-1' });
  await expect(panel.getByText('🔒 خاص')).toBeVisible();
  // No private reply to my own comment.
  await expect(panel.getByRole('button', { name: 'رد خاص على منى علي' })).toHaveCount(0);

  // A normal reply still uses the first call.
  await panel.getByRole('button', { name: 'رد', exact: true }).first().click();
  await panel.getByRole('textbox', { name: 'اكتب تعليق' }).fill('رد للكل');
  await panel.getByRole('button', { name: 'ابعت' }).click();
  await expect(panel.getByText('رد للكل')).toBeVisible();
  expect(state.posts[0]?.comments.at(-1)?.privateTo).toBeUndefined();
});

test('a shared post link asks a signed-out visitor to sign in', async ({ page }) => {
  const state = defaultState();
  await mockApi(page, state);
  await page.goto('/#/khawater/post-1');
  // The welcome sheet opens by itself; closed, the page still says what to do.
  const welcome = page.getByRole('dialog', { name: 'أهلاً بيك في فيد واستفيد' });
  await expect(welcome).toBeVisible();
  await welcome.getByRole('button', { name: 'اقفل' }).click();
  await expect(page.getByRole('heading', { name: 'سجّل دخولك عشان تشوف الخاطرة دي' })).toBeVisible();
});

test('«شاهدها» counts every time a post comes into view, sent in one batch', async ({ page }) => {
  const state = defaultState();
  await mockApi(page, state);
  await signedIn(page, state);
  await page.goto('/#/khawater');
  const post = page.getByRole('article', { name: 'خاطرة هالة محمود' });
  await expect(post.getByText('25 شاهدها')).toBeVisible();
  // Reaction faces have no coloured circle behind them any more.
  await expect(
    post
      .getByRole('img', { name: /أعجبني/ })
      .locator('span')
      .first(),
  ).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  // A short screen, so the post can leave it.
  await page.setViewportSize({ width: page.viewportSize()?.width ?? 360, height: 400 });
  const top = () =>
    page.evaluate(() => {
      window.scrollTo(0, 0);
    });
  await top();
  await page.waitForTimeout(300);
  await post.scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
  // Away and back: a second view.
  await top();
  await page.waitForTimeout(300);
  await post.scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
  expect(state.calls.some((c) => c.fn === 'post_views_add')).toBe(false);
  // Sent when the app goes to the background (otherwise about once a minute).
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect.poll(() => state.calls.filter((c) => c.fn === 'post_views_add').length).toBe(1);
  const sent = state.calls.find((c) => c.fn === 'post_views_add')?.args.p_views as Record<
    string,
    number
  >;
  expect(sent['post-1']).toBeGreaterThanOrEqual(2);
  await expect(post.getByText(`${String(25 + (sent['post-1'] ?? 0))} شاهدها`)).toBeVisible();
});

/** Tracks the page's audio; with `touchFirst`, it refuses to play before a touch, like phones. */
async function watchAudio(page: Page, touchFirst = false) {
  await page.addInitScript((touch) => {
    const w = window as unknown as { audios: HTMLMediaElement[]; touched: boolean };
    w.audios = [];
    w.touched = !touch;
    window.addEventListener(
      'pointerdown',
      () => {
        w.touched = true;
      },
      true,
    );
    // eslint-disable-next-line @typescript-eslint/unbound-method -- called with its element below
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function (this: HTMLMediaElement) {
      if (!w.audios.includes(this)) w.audios.push(this);
      if (!w.touched) return Promise.reject(new DOMException('a touch first', 'NotAllowedError'));
      return play.call(this);
    };
  }, touchFirst);
  return () =>
    page.evaluate(() =>
      (window as unknown as { audios: HTMLMediaElement[] }).audios.some(
        (a) => !a.paused && Boolean(a.getAttribute('src')),
      ),
    );
}

test('«📻 إذاعاتي»: plays with «خواطر», 🔊 on the button, the volume, ☰, 🔀 and 📌', async ({
  page,
}, info) => {
  const state = defaultState();
  await mockApi(page, state);
  await signedIn(page, state);
  const sounding = await watchAudio(page);
  const streams: string[] = [];
  await page.route(
    (url) => STATIONS.some((s) => s.url === url.href),
    (route) => {
      streams.push(route.request().url());
      return route.fulfill({ status: 200, contentType: 'audio/wav', body: quiet() });
    },
  );
  // Heard last time: the Cairo Quran radio.
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('seen')) localStorage.setItem('fw_radio_last', 's01');
    sessionStorage.setItem('seen', '1');
  });
  await page.goto('/#/khawater');
  // It plays at once, without opening «إذاعاتي».
  const bar = page.getByRole('toolbar', { name: 'أزرار الرئيسية' });
  await expect(bar.getByRole('button', { name: 'اكتم الإذاعة' })).toBeVisible();
  await expect.poll(sounding).toBe(true);
  expect(streams.length).toBeGreaterThan(0);
  expect(streams).not.toContain(STATIONS[0]?.url);

  await bar.getByRole('link', { name: 'إذاعاتي', exact: true }).click();
  const radio = page.getByRole('region', { name: 'إذاعاتي' });
  const first = (await radio.getByRole('heading').textContent()) ?? '';
  expect(first).not.toBe('إذاعة القرآن الكريم من القاهرة');
  expect(STATIONS.find((s) => s.name === first)?.url).toBe(streams.at(-1));
  await expect(radio.getByText('على الهوا دلوقتي')).toBeVisible();
  // A quarter of the volume at first; up by hand, and kept.
  const volume = radio.getByRole('slider', { name: 'علّي أو وطّي الصوت' });
  await expect(volume).toHaveValue('25');
  expect(
    await page.evaluate(
      () => (window as unknown as { audios: HTMLMediaElement[] }).audios[0]?.volume,
    ),
  ).toBe(0.25);
  await volume.fill('60');
  await expect
    .poll(() =>
      page.evaluate(() => (window as unknown as { audios: HTMLMediaElement[] }).audios[0]?.volume),
    )
    .toBe(0.6);
  await expectNoHorizontalScroll(page);
  await snap(page, info, '85-khawater-radio', false);
  await expectAccessible(page);

  await radio.getByRole('button', { name: 'كل الإذاعات' }).click();
  const list = page.getByRole('dialog', { name: 'اختار إذاعة' });
  await expect(list.getByText('50 إذاعة ببلاش، على الهوا')).toBeVisible();
  await list.getByRole('button', { name: 'فيروز', exact: true }).click();
  await expect(radio.getByRole('heading', { name: 'فيروز' })).toBeVisible();
  await expect(radio.getByText('على الهوا دلوقتي')).toBeVisible();
  expect(streams.at(-1)).toBe(STATIONS.find((s) => s.name === 'فيروز')?.url);

  await radio.getByRole('button', { name: 'إذاعة تانية' }).click();
  await expect(radio.getByRole('heading', { name: 'فيروز' })).toHaveCount(0);
  await expect(radio.getByText('على الهوا دلوقتي')).toBeVisible();

  // 📌 Pin the station playing now: «خواطر» opens on it every time.
  const pinnedName = (await radio.getByRole('heading').textContent()) ?? '';
  const pin = radio.getByRole('button', { name: 'ثبّت الإذاعة دي' });
  await pin.click();
  await expect(pin).toHaveAttribute('aria-pressed', 'true');
  await expect(radio.getByText('مثبّتة، هتفتح عليها كل مرة')).toBeVisible();
  await snap(page, info, '86-khawater-radio-pinned', false);
  // On another page it goes on, with its button in the header; it can be turned off there.
  await page.goto('/#/ads');
  const mute = page.getByRole('banner').getByRole('button', { name: 'اكتم الإذاعة' });
  await expect(mute).toBeVisible();
  await page.waitForTimeout(300);
  expect(await sounding()).toBe(true);
  // Locked, or in another app: still on.
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.waitForTimeout(300);
  expect(await sounding()).toBe(true);
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: false });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await mute.click();
  await expect.poll(sounding).toBe(false);
  await page.getByRole('banner').getByRole('button', { name: 'شغّل صوت الإذاعة' }).click();
  await expect.poll(sounding).toBe(true);
  await page.goto('/#/khawater');
  await bar.getByRole('link', { name: 'إذاعاتي', exact: true }).click();
  await expect(radio.getByRole('heading', { name: pinnedName })).toBeVisible();
  await expect(radio.getByText('على الهوا دلوقتي')).toBeVisible();
  expect(streams.at(-1)).toBe(STATIONS.find((s) => s.name === pinnedName)?.url);
  // From the list: 📌 another station, then let it go.
  await radio.getByRole('button', { name: 'كل الإذاعات' }).click();
  const pinFairouz = list.getByRole('button', { name: 'ثبّت فيروز' });
  await pinFairouz.click();
  await expect(pinFairouz).toHaveAttribute('aria-pressed', 'true');
  await snap(page, info, '87-khawater-radio-pin-list', false);
  await expectAccessible(page);
  await expect(
    list.getByRole('button', { name: `ثبّت ${pinnedName}`, exact: true }),
  ).toHaveAttribute('aria-pressed', 'false');
  expect(await page.evaluate(() => localStorage.getItem('fw_radio_pin'))).toBe(
    STATIONS.find((s) => s.name === 'فيروز')?.id,
  );
  await pinFairouz.click();
  await expect(pinFairouz).toHaveAttribute('aria-pressed', 'false');
  await page.keyboard.press('Escape');
  await expect(list).toHaveCount(0);

  // 🔇 from the button at the top, back to the posts: still quiet.
  await bar.getByRole('button', { name: 'اكتم الإذاعة' }).click();
  await expect(radio.getByText('دوس ▶ وسمّع')).toBeVisible();
  await expect.poll(sounding).toBe(false);
  await bar.getByRole('link', { name: 'إذاعاتي', exact: true }).click();
  await expect(radio).toHaveCount(0);
  await expect(page.getByRole('article', { name: 'خاطرة هالة محمود' })).toBeVisible();
  // Turned off by hand: it stays off next time, until 🔊.
  const heard = streams.length;
  await page.reload();
  await expect(bar.getByRole('button', { name: 'شغّل صوت الإذاعة' })).toBeVisible();
  await page.waitForTimeout(300);
  expect(streams).toHaveLength(heard);
  await bar.getByRole('button', { name: 'شغّل صوت الإذاعة' }).click();
  await expect(bar.getByRole('button', { name: 'اكتم الإذاعة' })).toBeVisible();
  await expect.poll(sounding).toBe(true);
  await bar.getByRole('link', { name: 'إذاعاتي', exact: true }).click();
  await expect(volume).toHaveValue('60');

  // Only a broadcast stops it.
  await page.goto('/#/khawater/post-1');
  await expect(page.getByRole('region', { name: 'التعليقات' })).toBeVisible();
  await page.waitForTimeout(200);
  expect(await sounding()).toBe(true);
  await page.goto('/#/live/none');
  await expect.poll(sounding).toBe(false);
});

test('a station that does not answer on opening: another one plays instead', async ({ page }) => {
  const state = defaultState();
  await mockApi(page, state);
  await signedIn(page, state);
  const sounding = await watchAudio(page);
  const streams: string[] = [];
  await page.route(
    (url) => STATIONS.some((s) => s.url === url.href),
    (route) => {
      streams.push(route.request().url());
      // The first one is off the air (every time the phone asks for it).
      return route.request().url() === streams[0]
        ? route.fulfill({ status: 404, body: '' })
        : route.fulfill({ status: 200, contentType: 'audio/wav', body: quiet() });
    },
  );
  await page.goto('/#/khawater');
  const bar = page.getByRole('toolbar', { name: 'أزرار الرئيسية' });
  await expect.poll(() => new Set(streams).size).toBeGreaterThan(1);
  await expect.poll(sounding).toBe(true);
  await expect(bar.getByRole('button', { name: 'اكتم الإذاعة' })).toBeVisible();
  await bar.getByRole('link', { name: 'إذاعاتي', exact: true }).click();
  const radio = page.getByRole('region', { name: 'إذاعاتي' });
  await expect(radio.getByText('على الهوا دلوقتي')).toBeVisible();
  const name = await radio.getByRole('heading').textContent();
  expect(STATIONS.find((s) => s.name === name)?.url).toBe(streams.at(-1));
});

test('a phone that wants a touch first: the radio starts with the first touch', async ({
  page,
}) => {
  const state = defaultState();
  await mockApi(page, state);
  await signedIn(page, state);
  const sounding = await watchAudio(page, true);
  await page.goto('/#/khawater');
  const bar = page.getByRole('toolbar', { name: 'أزرار الرئيسية' });
  await expect(bar.getByRole('button', { name: 'شغّل صوت الإذاعة' })).toBeVisible();
  await page.waitForTimeout(200);
  expect(await sounding()).toBe(false);
  // Any touch on the page starts it.
  await page.getByRole('button', { name: /أونلاين دلوقتي/ }).click();
  await expect(bar.getByRole('button', { name: 'اكتم الإذاعة' })).toBeVisible();
  await expect.poll(sounding).toBe(true);
});

test('the tabs stay at the top while the posts scroll, with a mark for what is new', async ({
  page,
}) => {
  const state = defaultState();
  await mockApi(page, state);
  await signedIn(page, state);
  await page.goto('/#/khawater');
  await expect(page.getByRole('article', { name: 'خاطرة هالة محمود' })).toBeVisible();
  await page.evaluate(() => {
    window.scrollTo(0, document.body.scrollHeight);
  });
  const header = page.getByRole('banner');
  await expect.poll(async () => Math.round((await header.boundingBox())?.y ?? -1)).toBe(0);
  await expect(page.getByRole('toolbar', { name: 'أزرار الرئيسية' })).not.toBeInViewport();
  const home = header.getByRole('link', { name: 'الرئيسية' });
  await expect(home.locator('span')).toHaveCount(1);
  // «الرئيسية» again goes back to the top.
  await home.click();
  await expect(page.getByRole('toolbar', { name: 'أزرار الرئيسية' })).toBeInViewport();
});

test('answer «سؤال النهارده»', async ({ page }) => {
  const state = defaultState();
  await mockApi(page, state);
  await signedIn(page, state);
  await page.goto('/#/khawater');
  await (await showQuestion(page)).getByRole('button', { name: 'جاوب ‹' }).click();
  const sheet = page.getByRole('dialog', { name: 'خاطرة جديدة' });
  await expect(sheet.getByText('إجابة على: إيه أحلى حاجة حصلتلك النهارده؟')).toBeVisible();
  await sheet.getByRole('textbox', { name: 'الخاطرة' }).fill('شفت صاحبي بعد سنين ❤️');
  await sheet.getByRole('button', { name: 'انشر' }).click();
  await expect
    .poll(() => state.calls.find((c) => c.fn === 'post_create')?.args.p_question)
    .toBe('q-1');
});

test('comments open under the post like the big social apps: reply, react, edit, fold', async ({
  page,
}, info) => {
  const state = defaultState();
  await mockApi(page, state);
  await signedIn(page, state);
  await page.goto('/#/khawater');
  const post = page.getByRole('article', { name: 'خاطرة هالة محمود' });
  await post.getByRole('button', { name: 'تعليق', exact: true }).click();
  const panel = post.getByRole('region', { name: 'التعليقات' });
  await expect(panel.getByText('ربنا يديمها عليك 🌸')).toBeVisible();
  await expect(panel.getByText('الكاتب')).toBeVisible();
  // Replies fold after the first one.
  await expect(panel.getByText('آمين يارب')).toHaveCount(0);
  await panel.getByRole('button', { name: /عرض 1 رد تانيين/ }).click();
  await expect(panel.getByText('آمين يارب')).toBeVisible();

  // iPhone zooms the page into any field under 16px (the comment bar then looks cut off).
  const sizes = await panel
    .locator('input:visible, textarea:visible, select:visible')
    .evaluateAll((els) => els.map((e) => parseFloat(getComputedStyle(e).fontSize)));
  expect(Math.min(...sizes)).toBeGreaterThanOrEqual(16);

  await panel.getByRole('button', { name: 'رد' }).first().click();
  await expect(panel.getByText('بترد على سعيد حسن')).toBeVisible();
  await panel.getByRole('textbox', { name: 'اكتب تعليق' }).fill('أحلى صباح 😄');
  await panel.getByRole('button', { name: 'ابعت' }).click();
  await expect(panel.getByText('أحلى صباح 😄')).toBeVisible();
  expect(state.posts[0]?.comments.at(-1)?.parent).toBe('c-1');

  await panel.getByRole('button', { name: 'أعجبني سعيد حسن' }).click();
  await expect.poll(() => state.posts[0]?.comments[0]?.reactions.me).toBe('like');
  await snap(page, info, '82-khawater-post', false);
  await expectAccessible(page);

  // My comment: ⋯ → edit.
  await panel.getByRole('button', { name: 'خيارات تعليق منى علي' }).click();
  await page
    .getByRole('dialog', { name: 'منى علي' })
    .getByRole('button', { name: 'تعديل' })
    .click();
  await panel.getByRole('textbox', { name: 'اكتب تعليق' }).fill('أحلى صباح فعلاً 😄');
  await panel.getByRole('button', { name: 'ابعت' }).click();
  await expect(panel.getByText('أحلى صباح فعلاً 😄')).toBeVisible();
  await expect(panel.getByText('اتعدّل', { exact: true })).toBeVisible();

  // No new page: the comments stay under the post, and its count folds them.
  await expect(page).toHaveURL(/#\/khawater$/);
  await post.getByRole('button', { name: /تعليق/, expanded: true }).click();
  await expect(panel).toHaveCount(0);
});

test('a post opened from a notice shows the post above its comments', async ({ page }) => {
  const state = defaultState();
  await mockApi(page, state);
  await signedIn(page, state);
  await page.goto('/#/khawater/post-1');
  const post = page.getByRole('article', { name: 'خاطرة هالة محمود' });
  await expect(post).toBeVisible();
  await expect(
    post.getByRole('region', { name: 'التعليقات' }).getByText('ربنا يديمها عليك 🌸'),
  ).toBeVisible();
});

test('my post: who sees it, then delete', async ({ page }) => {
  const state = defaultState();
  await mockApi(page, state);
  await signedIn(page, state);
  await page.goto('/#/khawater');
  await page.getByRole('link', { name: 'خواطري', exact: true }).click();
  const mine = page.getByRole('article', { name: 'خاطرة منى علي' });
  await mine.getByRole('button', { name: 'خيارات الخاطرة' }).click();
  const menu = page.getByRole('dialog', { name: 'خاطرتك' });
  await menu.getByRole('radio', { name: /للكل/ }).click();
  await expect(menu.getByRole('radio', { name: /للكل/ })).toBeChecked();
  await expect.poll(() => state.posts.find((p) => p.id === 'post-3')?.visibility).toBe('public');
  await menu.getByRole('button', { name: '🗑️ مسح' }).click();
  await page
    .getByRole('dialog', { name: 'تمسح الخاطرة؟' })
    .getByRole('button', { name: 'مسح' })
    .click();
  await expect.poll(() => state.posts.some((p) => p.id === 'post-3')).toBe(false);
});

test('a member page shows their posts first, then their tree', async ({ page }) => {
  const state = defaultState();
  await mockApi(page, state);
  await signedIn(page, state);
  await page.goto('/#/u/p-3');
  await expect(page.getByRole('tab', { name: '📝 خواطره' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(page.getByText('الصبح بدري وكوباية شاي')).toBeVisible();
  await page.getByRole('tab', { name: '🌳 شجرته' }).click();
  await expect(page.getByRole('heading', { name: 'شجرة هالة محمود' })).toBeVisible();
});

test('admin: reported posts can be hidden', async ({ page }) => {
  await mockApi(page);
  const state = await mockAdmin(page);
  await adminSignedIn(page);
  await page.goto('/#/admin/khawater');
  await expect(page.getByText('كلام مش لطيف')).toBeVisible();
  await page.getByRole('button', { name: 'اخفيها' }).click();
  await expect
    .poll(() => state.calls.some((c) => c.path === '/rest/v1/rpc/admin_hide_post'))
    .toBe(true);
});

test('a post the admin pinned shows first, once, and not in «خواطري»', async ({ page }, info) => {
  const state = defaultState();
  const older = state.posts.find((p) => p.id === 'post-2');
  if (older) older.pinnedAgo = 5;
  // One with a colour card too: its pin is on the card.
  const colour = state.posts.find((p) => p.id === 'post-1');
  if (colour) Object.assign(colour, { pinnedAgo: 9, bg: 'g2', shares: 4 });
  await mockApi(page, state);
  await signedIn(page, state);
  await page.goto('/#/khawater');
  const posts = page.getByRole('article');
  await expect(posts.first().getByRole('img', { name: 'مثبّتة من الإدارة' })).toBeVisible();
  await expect(posts.nth(1).getByRole('img', { name: 'مثبّتة من الإدارة' })).toBeVisible();
  await posts.nth(1).scrollIntoViewIfNeeded();
  await snap(page, info, '87-khawater-pinned', false);
  await expect(posts.first().getByText(/اللي بيصبر على حاجة بيحبها/)).toBeVisible();
  // Not again further down.
  await expect(page.getByText(/اللي بيصبر على حاجة بيحبها/)).toHaveCount(1);
  // Nor in «خواطري».
  await page.getByRole('link', { name: 'خواطري', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'خواطري' })).toBeVisible();
  await expect(page.getByRole('img', { name: 'مثبّتة من الإدارة' })).toHaveCount(0);
});

test('admin: pin up to 3 posts to the top, see them and unpin', async ({ page }) => {
  await mockApi(page);
  const state = await mockAdmin(page);
  state.pinnedPosts = ['x-1', 'x-2'];
  await adminSignedIn(page);
  await page.goto('/#/admin/khawater');
  await page.getByRole('button', { name: 'آخر ٧ أيام' }).click();
  const good = page.getByRole('listitem').filter({ hasText: 'صباح الخير على أحلى ناس' });
  await good.getByRole('button', { name: '📌 ثبّتها فوق' }).click();
  await expect(page.getByText('اتثبّتت فوق الخواطر ✓')).toBeVisible();
  expect(state.pinnedPosts).toEqual(['x-1', 'x-2', 'post-8']);

  // A fourth is refused with the reason.
  const bad = page.getByRole('listitem').filter({ hasText: 'كلام مش لطيف' });
  await bad.getByRole('button', { name: '📌 ثبّتها فوق' }).click();
  await expect(page.getByText('فيه ٣ خواطر مثبّتة، شيل واحدة الأول')).toBeVisible();

  await page.getByRole('button', { name: '📌 المثبّتة' }).click();
  await expect(good.getByText('📌 مثبّتة')).toBeVisible();
  await good.getByRole('button', { name: 'شيل التثبيت' }).click();
  await expect.poll(() => state.pinnedPosts).toEqual(['x-1', 'x-2']);
});

test('admin: change «سؤال النهارده», set one for a day, and skip', async ({ page }, info) => {
  await mockApi(page);
  const state = await mockAdmin(page);
  await adminSignedIn(page);
  await page.goto('/#/admin/khawater');
  await page.getByRole('button', { name: '💡 سؤال النهارده' }).click();
  await expect(page.getByText('إيه أحلى حاجة حصلتلك النهارده؟').first()).toBeVisible();

  await page.getByRole('button', { name: /غيّر سؤال النهارده/ }).click();
  const sheet = page.getByRole('dialog', { name: 'سؤال جديد' });
  await sheet.getByRole('textbox').fill('رمضان كريم 🌙 إيه أكتر حاجة بتحبها في رمضان؟');
  await expect(sheet.getByRole('radio', { name: /النهارده على طول/ })).toBeChecked();
  await sheet.getByRole('button', { name: 'احفظ' }).click();
  await expect(
    page.getByText('رمضان كريم 🌙 إيه أكتر حاجة بتحبها في رمضان؟').first(),
  ).toBeVisible();
  expect(state.questions.at(-1)?.show_on).toMatch(/^\d{4}-\d{2}-\d{2}$/);

  await page.getByRole('switch', { name: 'مين الشخص اللي نفسك تشكره النهارده؟' }).click();
  await expect.poll(() => state.questions.find((q) => q.id === 'q-2')?.active).toBe(false);
  await page.getByRole('button', { name: /اللي بعده/ }).click();
  await expect
    .poll(() => state.calls.some((c) => c.path === '/rest/v1/rpc/admin_skip_question'))
    .toBe(true);
  await snap(page, info, '83-admin-questions', false);
  await expectAccessible(page);
});

test('reels open full screen and a swipe up goes on to the next reel', async ({ page }, info) => {
  const state = defaultState();
  const reel = (id: string, author: string, body: string, minutesAgo: number) => ({
    id,
    author,
    body,
    bg: null,
    mood: null,
    visibility: 'public' as const,
    minutesAgo,
    reactions: {},
    reads: [],
    comments: [],
    reel: { url: `https://cdn.e2e.test/${id}.mp4`, type: 'video' as const, poster: '' },
  });
  state.posts.unshift(
    reel('reel-a', 'p-3', 'أول ريل 🌅', 1),
    // A picture between them: the swipe goes past it.
    {
      ...reel('reel-pic', 'p-3', 'صورة بين الريلز', 1.5),
      reel: { url: 'https://cdn.e2e.test/reel-pic.svg', type: 'image' as const, poster: '' },
    },
    reel('reel-b', 'p-2', 'تاني ريل 🌊', 2),
  );
  await mockApi(page, state);
  await signedIn(page, state);
  await page.goto('/#/khawater');
  const first = page.getByRole('button', { name: /^افتح ريلز/ }).first();
  await first.click();
  const viewer = page.getByRole('dialog', { name: 'ريلز', exact: true });
  await expect(viewer.getByRole('button', { name: 'أول ريل 🌅' })).toBeInViewport();
  await expect(viewer.getByRole('region')).toHaveCount(2);
  await expect(viewer.getByText('صورة بين الريلز')).toHaveCount(0);
  // A finger swipe up: the next reel fills the screen (not the next post of the feed).
  const feedAt = await page.evaluate(() => window.scrollY);
  const cdp = await page.context().newCDPSession(page);
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', y?: number) =>
    cdp.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: y === undefined ? [] : [{ x: 200, y }],
    });
  await touch('touchStart', 600);
  for (let i = 1; i <= 12; i++) await touch('touchMove', 600 - i * 33);
  await touch('touchEnd');
  await expect(viewer.getByRole('button', { name: 'تاني ريل 🌊' })).toBeInViewport();
  await expect(viewer.getByRole('button', { name: 'أول ريل 🌅' })).not.toBeInViewport();
  expect(await page.evaluate(() => window.scrollY)).toBe(feedAt);
  await snap(page, info, '94-khawater-reels-next', false);
  await page.keyboard.press('ArrowUp');
  await expect(viewer.getByRole('button', { name: 'أول ريل 🌅' })).toBeInViewport();
  // One reel per screen, with its menu; the ❤️ on the side gives it a reaction.
  const slide = viewer.getByRole('region').first();
  const size = await slide.boundingBox();
  expect(size?.height ?? 0).toBeCloseTo(page.viewportSize()?.height ?? 0, 0);
  await expect(slide.getByRole('button', { name: 'خيارات الخاطرة' })).toBeVisible();
  await slide.getByRole('button', { name: 'عجبني' }).click();
  await expect(slide.getByRole('button', { name: /عجبني/ })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expectAccessible(page);
});

test('a wide video posted as a reel keeps its shape in the feed; a picture opens as a photo', async ({
  page,
}, info) => {
  const state = defaultState();
  const post = (id: string, body: string, minutesAgo: number, w: number, h: number) => ({
    id,
    author: 'p-3',
    body,
    bg: null,
    mood: null,
    visibility: 'public' as const,
    minutesAgo,
    reactions: {},
    reads: [],
    comments: [],
    image: { url: `https://cdn.e2e.test/${id}.svg`, w, h },
    reel: {
      url: `https://cdn.e2e.test/${id}.mp4`,
      type: 'video' as const,
      poster: `https://cdn.e2e.test/${id}.svg`,
    },
  });
  const pic = 'https://cdn.e2e.test/pic.svg';
  state.posts.unshift(
    post('wide', 'فيديو بالعرض', 1, 1024, 576),
    post('square', 'فيديو مربع', 2, 1080, 1080),
    post('tall', 'فيديو بالطول', 3, 720, 1280),
    {
      ...post('pic', 'صورة من الحالات', 4, 1080, 540),
      reel: { url: pic, type: 'image' as const, poster: '' },
    },
  );
  await mockApi(page, state);
  await signedIn(page, state);
  await page.goto('/#/khawater');
  const card = (body: string) => page.locator('article').filter({ hasText: body });
  const shape = async (body: string) => {
    const b = await card(body)
      .getByRole('button', { name: /^افتح ريلز/ })
      .boundingBox();
    return (b?.width ?? 0) / (b?.height ?? 1);
  };
  await expect.poll(() => shape('فيديو بالعرض')).toBeCloseTo(16 / 9, 1);
  expect(await shape('فيديو مربع')).toBeCloseTo(1, 1);
  expect(await shape('فيديو بالطول')).toBeLessThan(0.75);
  await snap(page, info, '95-khawater-wide-video', false);

  // Full screen, a wide video is alone; the swipe from a reel has only tall ones.
  const viewer = page.getByRole('dialog', { name: 'ريلز', exact: true });
  const opens = async (body: string) => {
    await card(body)
      .getByRole('button', { name: /^افتح ريلز/ })
      .click();
    await expect(viewer.getByRole('region')).toHaveCount(1);
    await expect(viewer.getByRole('button', { name: body })).toBeInViewport();
    await page.keyboard.press('Escape');
    await expect(viewer).toHaveCount(0);
  };
  await opens('فيديو بالعرض');
  await opens('فيديو مربع');
  await opens('فيديو بالطول');

  // The picture is a photo: it opens big by itself, not in the reels.
  const photo = card('صورة من الحالات');
  await expect(photo.getByRole('button', { name: /^افتح ريلز/ })).toHaveCount(0);
  await photo.getByRole('img', { name: /^صورة/ }).click();
  await expect(page.getByRole('dialog', { name: 'ريلز', exact: true })).toHaveCount(0);
  await expect(page.getByRole('dialog').locator(`img[src="${pic}"]`)).toBeVisible();
});

test('reels keep the sound on while swiping; a refused one is silent alone', async ({ page }) => {
  const state = defaultState();
  const reel = (id: string, body: string, minutesAgo: number) => ({
    id,
    author: 'p-3',
    body,
    bg: null,
    mood: null,
    visibility: 'public' as const,
    minutesAgo,
    reactions: {},
    reads: [],
    comments: [],
    reel: { url: `https://cdn.e2e.test/${id}.mp4`, type: 'video' as const, poster: '' },
  });
  state.posts.unshift(
    reel('reel-a', 'ريل ١', 1),
    reel('reel-b', 'ريل ٢', 2),
    reel('reel-c', 'ريل ٣', 3),
    reel('reel-d', 'ريل ٤', 4),
  );
  // Each video's first try is cut short (swiped on: AbortError), like a fast swipe; reel ٣
  // is refused sound (a phone that wants a touch first).
  await page.addInitScript(() => {
    const tried = new WeakSet<HTMLMediaElement>();
    HTMLMediaElement.prototype.play = function (this: HTMLMediaElement) {
      if (!tried.has(this)) {
        tried.add(this);
        return Promise.reject(new DOMException('interrupted', 'AbortError'));
      }
      if (this.src.includes('reel-c') && !this.muted)
        return Promise.reject(new DOMException('no touch', 'NotAllowedError'));
      return Promise.resolve();
    };
  });
  await mockApi(page, state);
  await signedIn(page, state);
  await page.goto('/#/khawater');
  await page
    .getByRole('button', { name: /^افتح ريلز/ })
    .first()
    .click();
  const viewer = page.getByRole('dialog', { name: 'ريلز', exact: true });
  const sound = viewer.getByRole('button', { name: /الصوت/ });
  const at = (name: string) =>
    viewer.getByRole('region', { name: 'ريلز هالة محمود' }).filter({
      has: page.getByRole('button', { name }),
    });
  await expect(at('ريل ١')).toBeInViewport({ ratio: 0.98 });
  await expect(sound).toHaveAccessibleName('اكتم الصوت');
  await page.keyboard.press('ArrowDown');
  await expect(at('ريل ٢')).toBeInViewport({ ratio: 0.98 });
  await expect(sound).toHaveAccessibleName('اكتم الصوت');
  await page.keyboard.press('ArrowDown');
  await expect(at('ريل ٣')).toBeInViewport({ ratio: 0.98 });
  await expect(sound).toHaveAccessibleName('شغّل الصوت');
  await page.keyboard.press('ArrowDown');
  await expect(at('ريل ٤')).toBeInViewport({ ratio: 0.98 });
  await expect(sound).toHaveAccessibleName('اكتم الصوت');
  // Close and sound, both on the right.
  const [close, speaker] = await Promise.all([
    viewer.getByRole('button', { name: 'اقفل' }).boundingBox(),
    sound.boundingBox(),
  ]);
  const half = (page.viewportSize()?.width ?? 0) / 2;
  expect(close?.x ?? 0).toBeGreaterThan(half);
  expect(speaker?.x ?? 0).toBeGreaterThan(half);
});

test('reels keep their sound on a phone that wants a touch on each video', async ({ page }) => {
  const state = defaultState();
  state.posts.unshift(
    ...[1, 2, 3, 4, 5, 6].map((n) => ({
      id: `reel-${String(n)}`,
      author: 'p-3',
      body: `فيديو رقم ${String(n)}`,
      bg: null,
      mood: null,
      visibility: 'public' as const,
      minutesAgo: n,
      reactions: {},
      reads: [],
      comments: [],
      reel: {
        url: `https://cdn.e2e.test/reel-${String(n)}.mp4`,
        type: 'video' as const,
        poster: '',
      },
    })),
  );
  // Like an iPhone: sound only for an element that was loaded or played during a tap.
  await page.addInitScript(() => {
    let tapping = false;
    const allowed = new WeakSet<HTMLMediaElement>();
    window.addEventListener(
      'click',
      () => {
        tapping = true;
        setTimeout(() => (tapping = false), 0);
      },
      true,
    );
    // eslint-disable-next-line @typescript-eslint/unbound-method -- called on the element below
    const load = HTMLMediaElement.prototype.load;
    HTMLMediaElement.prototype.load = function (this: HTMLMediaElement) {
      if (tapping) allowed.add(this);
      load.call(this);
    };
    HTMLMediaElement.prototype.play = function (this: HTMLMediaElement) {
      if (tapping) allowed.add(this);
      if (!this.muted && !allowed.has(this))
        return Promise.reject(new DOMException('no touch', 'NotAllowedError'));
      this.dataset.played = this.muted ? 'silent' : 'sound';
      return Promise.resolve();
    };
  });
  await mockApi(page, state);
  await signedIn(page, state);
  await page.goto('/#/khawater');
  await page
    .getByRole('button', { name: /^افتح ريلز/ })
    .first()
    .click();
  const viewer = page.getByRole('dialog', { name: 'ريلز', exact: true });
  const check = async (n: number) => {
    await expect(viewer.getByRole('button', { name: `فيديو رقم ${String(n)}` })).toBeInViewport();
    await expect(viewer.locator(`video[src$="reel-${String(n)}.mp4"]`)).toHaveAttribute(
      'data-played',
      'sound',
    );
    await expect(viewer.getByRole('button', { name: 'اكتم الصوت' })).toBeVisible();
  };
  await check(1);
  for (const n of [2, 3, 4, 5, 6]) {
    await page.keyboard.press('ArrowDown');
    await check(n);
  }
  for (const n of [5, 4]) {
    await page.keyboard.press('ArrowUp');
    await check(n);
  }
});

test('«الميزانية» from «الرئيسية»: the board for every member', async ({ page }, info) => {
  const state = defaultState();
  await mockApi(page, state);
  await signedIn(page, state);
  await page.goto('/#/khawater');
  const bar = page.getByRole('toolbar', { name: 'أزرار الرئيسية' });
  await bar.getByRole('link', { name: 'الميزانية' }).click();
  await expect(page).toHaveURL(/#\/budget$/);
  await expect(page.getByRole('heading', { name: 'الميزانية والأرباح' })).toBeVisible();
  await expect(page.getByText('ميزانية ديسمبر لتحويل النقاط لفلوس')).toBeVisible();
  await expect(page.getByText('5,320 ج', { exact: true })).toBeVisible();
  await expect(page.getByText('+ 320 مرحّل من نوفمبر')).toBeVisible();
  await expect(page.getByText('وصل لـ 38 عضو')).toBeVisible();
  await expect(page.getByRole('heading', { name: '⏳ المحجوز للصرف (1,200 ج)' })).toBeVisible();
  await expect(page.getByRole('heading', { name: '📅 النهارده (يوم 20 من 31)' })).toBeVisible();
  await expect(page.getByText('متاح للتحويل النهارده')).toBeVisible();
  await expect(page.getByText(/383 ج هيترحّلوا لو فضلوا/)).toBeVisible();
  await expect(page.getByText('مرحّل من ديسمبر')).toBeVisible();
  await expect(page.getByText('لحد 2,270 ج')).toBeVisible();
  await expect(page.getByText('سارة ع. · إنستاباي')).toBeVisible();
  // No fixed «نصيبك»: the fair-use steps name no amount per person.
  await expect(page.getByText(/نصيبك/)).toHaveCount(0);
  // «رسالتنا» at the end: the owner's message and the three shares of the profits.
  const message = page.getByRole('region', { name: '❤️ رسالتنا في حب بلدنا وأهلها' });
  await expect(message.getByRole('listitem')).toHaveText([
    /قسم للمتابعين/,
    /قسم للتطوير والخدمات/,
    /قسم للقائمين على المشروع/,
  ]);
  await expect(message.getByText(/نعلن لنفيد، ونتعاون لنستفيد/)).toBeVisible();
  await expectAccessible(page);
  // The member's own conditions, right under the month's tiles.
  await expect(page.getByRole('heading', { name: 'شروط تحقيق الربح' })).toBeVisible();
  await snap(page, info, 'budget-2-page');
});

test('a public words-only post gets its own picture for Facebook and WhatsApp previews', async ({
  page,
}, info) => {
  const state = defaultState();
  await mockApi(page, state);
  await signedIn(page, state);
  await page.goto('/#/khawater');
  await page.getByRole('button', { name: 'بتفكر في إيه يا منى؟' }).click();
  const sheet = page.getByRole('dialog', { name: 'خاطرة جديدة' });
  await sheet
    .getByRole('textbox', { name: 'الخاطرة' })
    .fill('يارب يارب، تصوم رمضان في الحرم وتصلي التراويح في مكة 🤍');
  await sheet.getByRole('button', { name: '🎲 لون عشوائي' }).click();
  await sheet.getByRole('button', { name: 'انشر' }).click();
  // Drawn on the phone, uploaded like a photo and saved on the post.
  await expect.poll(() => Object.keys(state.sharePictures).length).toBe(1);
  const url = Object.values(state.sharePictures)[0] ?? '';
  const path = state.uploads.find((u) => url.endsWith(u)) ?? '';
  expect(path in state.uploadBodies).toBe(true);
  const body = state.uploadBodies[path];
  // The JPEG inside the upload: 1200 × 630, the shape link previews use.
  const start = body.indexOf(Buffer.from([0xff, 0xd8, 0xff]));
  const jpeg = body.subarray(start, body.lastIndexOf(Buffer.from([0xff, 0xd9])) + 2);
  expect(start).toBeGreaterThanOrEqual(0);
  const size = await page.evaluate(async (b64) => {
    const img = new Image();
    img.src = `data:image/jpeg;base64,${b64}`;
    await img.decode();
    return [img.naturalWidth, img.naturalHeight];
  }, jpeg.toString('base64'));
  expect(size).toEqual([1200, 630]);
  // As a Facebook post shows it.
  await page.setViewportSize({ width: 600, height: 315 });
  await page.setContent(
    `<body style="margin:0;background:#fff"><img style="width:600px;display:block" src="data:image/jpeg;base64,${jpeg.toString('base64')}"></body>`,
  );
  await snap(page, info, 'share-picture', false);
});

test('a post past the daily limit is published and says why it paid nothing', async ({ page }) => {
  const state = defaultState();
  await mockApi(page, state);
  await page.route('**/rest/v1/rpc/my_khawater_award', (route) =>
    route.fulfill({ json: { awarded: 0, on: true, fresh: true, capped: true } }),
  );
  await signedIn(page, state);
  await page.goto('/#/khawater');
  await page.getByRole('button', { name: 'بتفكر في إيه يا منى؟' }).click();
  const sheet = page.getByRole('dialog', { name: 'خاطرة جديدة' });
  await sheet.getByRole('textbox', { name: 'الخاطرة' }).fill('خاطرة زيادة');
  await sheet.getByRole('button', { name: 'انشر' }).click();
  await expect.poll(() => state.posts[0]?.body).toBe('خاطرة زيادة');
  await expect(page.getByText(/وصلت لحد نقاط الخواطر النهارده/)).toBeVisible();
});

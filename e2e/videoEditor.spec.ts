import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { expectAccessible, expectNoHorizontalScroll, snap } from './helpers';
import { adminSignedIn, mockAdmin } from './mockAdmin';
import { API, defaultState, mockApi, signedIn, type MockState } from './mockApi';

const fixture = (name: string) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url));
const SHORT = { name: 'short.webm', mimeType: 'video/webm', buffer: fixture('clip.webm') };
/** 75 seconds with a hum, so a minute of it at most may go up. */
const LONG = { name: 'long.webm', mimeType: 'video/webm', buffer: fixture('long.webm') };
const TONE = fixture('tone.mp3');

const SOUNDS = [
  { id: 'a', title: 'دعاء السفر', artist: '', category: 'dua' },
  { id: 'b', title: 'Sunny Day', artist: 'فرقة', category: 'foreign' },
].map((s) => ({
  ...s,
  url: `${API}/sounds/tone.mp3`,
  duration_ms: 3000,
  credit: 'Travel – A. Maker (CC BY 4.0)',
}));

/** Signs in on the home page and keeps every video that goes up. */
async function home(page: Page, state: MockState): Promise<Buffer[]> {
  const up: Buffer[] = [];
  state.sounds = SOUNDS;
  await mockApi(page, state);
  await page.route(/\/storage\/v1\/object\/ads\/members\/[^/]+\.mp4$/, async (route) => {
    const body = route.request().postDataBuffer();
    // The storage client wraps the file in a form: it starts at the ftyp box.
    if (body) up.push(body.subarray(Math.max(0, body.indexOf('ftyp', 0, 'latin1') - 4)));
    await route.fallback();
  });
  await page.route('**/sounds/tone.mp3', (route) =>
    route.fulfill({
      body: TONE,
      contentType: 'audio/mpeg',
      headers: { 'access-control-allow-origin': '*' },
    }),
  );
  await signedIn(page, state);
  await page.goto('/#/khawater');
  return up;
}

interface Facts {
  format: { duration: string };
  streams: { codec_type: string; codec_name: string; width?: number; height?: number }[];
}
function look(video: Buffer, info: TestInfo): { file: string; facts: Facts } {
  const file = info.outputPath('up.mp4');
  writeFileSync(file, video);
  const out = execFileSync(
    'ffprobe',
    ['-v', 'error', '-show_format', '-show_streams', '-of', 'json', file],
    { encoding: 'utf8' },
  );
  return { file, facts: JSON.parse(out) as Facts };
}

test('one button beside «بتفكر في إيه»: a photo opens the writing box, a video its editor', async ({
  page,
}) => {
  const state = defaultState();
  await home(page, state);
  const picker = page.getByTestId('home-media-file');
  await expect(page.getByRole('button', { name: 'نزّل صورة أو فيديو' })).toHaveCount(1);
  await expect(picker).toHaveAttribute('accept', 'image/*,video/*');

  await picker.setInputFiles(SHORT);
  const editor = page.getByRole('dialog', { name: 'فيديو جديد' });
  await editor.getByPlaceholder('اكتب حاجة عن الفيديو…').fill('أول فيديو');
  await editor.getByRole('button', { name: 'انشر', exact: true }).click();
  await expect(page.getByText('نزل الفيديو ✓')).toBeVisible();
  const made = state.calls.find((c) => c.fn === 'story_create')?.args;
  expect(made).toMatchObject({ p_type: 'video', p_post: true, p_caption: 'أول فيديو' });
  await expect(page.getByRole('article').first()).toContainText('أول فيديو');
});

test('a long video: a part of it, an added sound and words, all in the file that goes up', async ({
  page,
}, info) => {
  const state = defaultState();
  const up = await home(page, state);
  await page.getByTestId('home-media-file').setInputFiles(LONG);
  const editor = page.getByRole('dialog', { name: 'فيديو جديد' });
  await expect(editor.getByText('الفيديو طوله 1:15، اختار الجزء اللي عايزه')).toBeVisible();
  await expect(editor.getByText('60 ثانية · من 0:00 لحد 1:00')).toBeVisible();

  // The end goes past a minute: the start follows it.
  const end = editor.getByRole('slider', { name: 'نهاية الجزء' });
  await end.press('ArrowLeft');
  await end.press('ArrowLeft');
  await expect(editor.getByText('60 ثانية · من 0:02 لحد 1:02')).toBeVisible();
  // By finger: the start, to the left, to about 58 s.
  const start = editor.getByRole('slider', { name: 'بداية الجزء' });
  const s = await start.boundingBox();
  const e = await end.boundingBox();
  if (!s || !e) throw new Error('no handles');
  const perSecond = (s.x - e.x - s.width) / 60;
  const y = s.y + s.height / 2;
  await page.mouse.move(s.x + s.width / 2, y);
  await page.mouse.down();
  await page.mouse.move(s.x + s.width / 2 - perSecond * 56, y, { steps: 6 });
  await page.mouse.up();
  await expect(editor.getByText(/^⏱ [345] ثانية · من 0:5[789] لحد 1:02$/)).toBeVisible();
  await expect(editor.locator('img')).toHaveCount(12);
  await expectNoHorizontalScroll(page);
  await snap(page, info, '95-video-trim', false);
  await expectAccessible(page);

  await editor.getByRole('button', { name: 'أضف صوت' }).click();
  const sounds = editor.getByRole('region', { name: 'أضف صوت' });
  await expect(sounds.getByRole('button', { name: 'تواشيح' })).toHaveCount(0);
  await sounds.getByRole('button', { name: 'أدعية', exact: true }).click();
  await expect(sounds.getByText('Sunny Day')).toHaveCount(0);
  await sounds.getByRole('button', { name: /دعاء السفر/ }).click();
  await expect(sounds.getByRole('button', { name: /دعاء السفر/ })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(sounds.getByRole('slider', { name: 'صوت الفيديو' })).toHaveValue('30');
  await sounds.getByRole('slider', { name: 'صوت الفيديو' }).fill('0');
  await snap(page, info, '96-video-sound', false);
  await expectAccessible(page);
  await sounds.getByRole('button', { name: 'تمام' }).click();

  await editor.getByRole('button', { name: 'اكتب على الفيديو' }).click();
  await editor.getByRole('textbox', { name: 'اكتب الكلام هنا' }).fill('أجمل صباح\nمن أسيوط 🌅');
  const words = editor.getByTestId('video-stage').getByRole('button', { name: /أجمل صباح/ });
  const before = await words.boundingBox();
  if (!before) throw new Error('no words');
  await page.mouse.move(before.x + before.width / 2, before.y + before.height / 2);
  await page.mouse.down();
  await page.mouse.move(before.x + before.width / 2, before.y + before.height / 2 - 60, {
    steps: 5,
  });
  await page.mouse.up();
  const after = await words.boundingBox();
  expect(Math.round(before.y - (after?.y ?? 0))).toBe(60);
  await editor.getByRole('button', { name: 'أ كبير' }).click();
  expect((await words.boundingBox())?.width ?? 0).toBeGreaterThan(before.width * 1.1);
  await snap(page, info, '97-video-words', false);
  await expectAccessible(page);
  await editor.getByRole('button', { name: 'تمام' }).click();

  await editor.getByRole('button', { name: 'انشر', exact: true }).click();
  await expect(page.getByText('نزل الفيديو ✓')).toBeVisible({ timeout: 30_000 });

  // Whose sound it is stands under the video.
  expect(state.calls.find((c) => c.fn === 'story_create')?.args.p_caption).toBe(
    '🎵 Travel – A. Maker (CC BY 4.0)',
  );
  expect(up).toHaveLength(1);
  const { file, facts } = look(up[0] ?? Buffer.alloc(0), info);
  const length = Number(facts.format.duration);
  expect(length).toBeGreaterThan(2);
  expect(length).toBeLessThan(6);
  expect(facts.streams.map((x) => x.codec_name).sort()).toEqual(['aac', 'h264']);
  // The gold box of the words is in the picture itself.
  const raw = execFileSync(
    'ffmpeg',
    [
      '-v',
      'error',
      '-ss',
      '1',
      '-i',
      file,
      '-frames:v',
      '1',
      '-f',
      'rawvideo',
      '-pix_fmt',
      'rgb24',
      '-',
    ],
    { maxBuffer: 1 << 26 },
  );
  let gold = 0;
  for (let i = 0; i + 2 < raw.length; i += 3) {
    const [r = 0, g = 0, b = 0] = raw.subarray(i, i + 3);
    if (Math.abs(r - 242) < 30 && Math.abs(g - 177) < 30 && b < 60) gold++;
  }
  expect(gold / (raw.length / 3)).toBeGreaterThan(0.03);
  // The added 880 Hz tone is what is heard; the video's own 440 Hz was turned all the way down.
  const loud = (hz: number) => {
    const out = execFileSync(
      'bash',
      [
        '-c',
        `ffmpeg -i "$1" -af "bandpass=f=${String(hz)}:width_type=h:w=40,volumedetect" -vn -f null - 2>&1`,
        '-',
        file,
      ],
      { encoding: 'utf8' },
    );
    return Number(/mean_volume: (-?[\d.]+) dB/.exec(out)?.[1]);
  };
  expect(loud(880)).toBeGreaterThan(loud(440) + 15);
});

test('an upload that fails keeps the editor and what was done in it', async ({ page }) => {
  const state = defaultState();
  state.postLimit = 'وصلت لحد الفيديوهات النهارده';
  await home(page, state);
  await page.getByTestId('home-media-file').setInputFiles(SHORT);
  const editor = page.getByRole('dialog', { name: 'فيديو جديد' });
  await editor.getByPlaceholder('اكتب حاجة عن الفيديو…').fill('هيفضل');
  await editor.getByRole('button', { name: 'انشر', exact: true }).click();
  await expect(page.getByText('وصلت لحد الفيديوهات النهارده')).toBeVisible();
  await expect(editor.getByPlaceholder('اكتب حاجة عن الفيديو…')).toHaveValue('هيفضل');
  await editor.getByRole('button', { name: 'اقفل' }).click();
  await expect(editor).toHaveCount(0);
});

test('a phone that cannot edit still publishes the video as it is', async ({ page }) => {
  await page.addInitScript(() => {
    Object.assign(window, { VideoEncoder: undefined, VideoDecoder: undefined });
  });
  const state = defaultState();
  await home(page, state);
  await page.getByTestId('home-media-file').setInputFiles(SHORT);
  const editor = page.getByRole('dialog', { name: 'فيديو جديد' });
  await expect(editor.getByRole('button', { name: 'انشر', exact: true })).toBeVisible();
  await expect(editor.getByRole('button', { name: 'أضف صوت' })).toHaveCount(0);
  await editor.getByRole('button', { name: 'انشر', exact: true }).click();
  await expect(page.getByText('نزل الفيديو ✓')).toBeVisible();
  expect(String(state.calls.find((c) => c.fn === 'story_create')?.args.p_url)).toMatch(/\.webm$/);
});

test('admin: add a sound only with the rights to it, hide it, delete it', async ({
  page,
}, info) => {
  const admin = await mockAdmin(page);
  await adminSignedIn(page);
  await page.goto('/#/admin/khawater');
  await page.getByRole('button', { name: '🎵 المقاطع' }).click();
  const box = page.getByRole('region', { name: 'مقاطع «أضف صوت»' });
  await box.getByLabel('اختار ملف').setInputFiles({
    name: 'دعاء الصباح.mp3',
    mimeType: 'audio/mpeg',
    buffer: TONE,
  });
  await expect(box.getByLabel('اسم المقطع')).toHaveValue('دعاء الصباح');
  const add = box.getByRole('button', { name: 'ضيف المقطع' });
  await expect(add).toBeDisabled();
  await box.getByText('عندي حق استخدام المقطع ده').click();
  await add.click();
  await expect(page.getByText('المقطع اتضاف ✓')).toBeVisible();
  const row = box.getByRole('listitem').filter({ hasText: 'دعاء الصباح' });
  await expect(row).toContainText('أدعية · 0:03');
  await snap(page, info, '98-admin-sounds');
  await expectAccessible(page);
  await row.getByRole('button', { name: 'اخفيه' }).click();
  await expect(row).toContainText('مخفي');
  await row.getByRole('button', { name: 'امسحه' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'امسحه' }).click();
  await expect(box.getByText('لسه مفيش مقاطع')).toBeVisible();
  expect(admin.sounds).toEqual([]);
});

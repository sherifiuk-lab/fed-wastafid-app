import { describe, expect, it, vi } from 'vitest';
import { sharedPost, snippet } from './[id]';

const ID = '3f2504e0-4f89-11d3-9a0c-0305e82c3301';
const ENV = { SUPABASE_URL: 'https://db.example', SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_x' };
const db = (body: unknown, status = 200) =>
  vi.fn<typeof fetch>(() => Promise.resolve(new Response(JSON.stringify(body), { status })));
const open = (search = '?r=gqq2xa&v=2') =>
  new Request(`https://rontab.com/p/${ID}${search}`, {
    headers: { 'User-Agent': 'facebookexternalhit/1.1' },
  });
const meta = (html: string, key: string) =>
  new RegExp(`<meta property="${key}" content="([^"]*)">`).exec(html)?.[1];

describe('/p/<post>: a shared post shows itself', () => {
  it('a photo post: its photo, the author and the first words; people go on to the post', async () => {
    const fetcher = db({
      id: ID,
      name: 'منى أحمد',
      body: 'يارب يارب <3',
      image: 'https://media.rontab.com/members/a.jpg',
      image_w: 1080,
      image_h: 1350,
      video: '',
      reel: false,
    });
    const res = await sharedPost(open(), ENV, ID, fetcher);
    const html = await res.text();
    expect(res.headers.get('Content-Type')).toContain('text/html');
    const [url, init] = fetcher.mock.calls[0] ?? [];
    expect(url).toBe('https://db.example/rest/v1/rpc/post_share_card');
    expect(init?.body).toBe(JSON.stringify({ p_post: ID }));
    expect(meta(html, 'og:image')).toBe('https://media.rontab.com/members/a.jpg');
    expect(meta(html, 'og:image:height')).toBe('1350');
    expect(meta(html, 'og:title')).toBe('💭 خاطرة من منى أحمد على فيد واستفيد');
    expect(meta(html, 'og:description')).toBe('يارب يارب &#60;3');
    expect(meta(html, 'og:url')).toBe(`https://rontab.com/p/${ID}`);
    // The referral stays: the share still counts for whoever shared it.
    expect(html).toContain(`location.replace("https://rontab.com/?r=gqq2xa&v=2#/khawater/${ID}")`);
  });

  it('a reel: its cover and video', async () => {
    const html = await (
      await sharedPost(
        open(),
        ENV,
        ID,
        db({
          id: ID,
          name: 'كريم',
          body: '',
          image: 'https://m/r.jpg',
          image_w: 0,
          image_h: 0,
          video: 'https://m/r.mp4',
          reel: true,
        }),
      )
    ).text();
    expect(meta(html, 'og:title')).toBe('🎬 ريل من كريم على فيد واستفيد');
    expect(meta(html, 'og:image')).toBe('https://m/r.jpg');
    expect(meta(html, 'og:image:width')).toBeUndefined();
    expect(meta(html, 'og:video')).toBe('https://m/r.mp4');
    expect(meta(html, 'og:type')).toBe('video.other');
  });

  it('not public, gone, a bad id or the database down: the home page picture', async () => {
    for (const [id, fetcher] of [
      [ID, db(null)],
      [ID, db({ message: 'x' }, 500)],
      ['nope', db({ id: 'nope' })],
      [ID, vi.fn(() => Promise.reject(new Error('offline')))],
    ] as const) {
      const html = await (await sharedPost(open(''), ENV, id, fetcher)).text();
      expect(meta(html, 'og:image')).toBe('https://rontab.com/og-image-v3.jpg');
      expect(meta(html, 'og:title')).toBe('🎁 فيد واستفيد — هدايا مجانية وخصومات يوميًا');
    }
  });

  it('cuts long words at a word', () => {
    expect(snippet('كلمة '.repeat(60), 30)).toBe('كلمة كلمة كلمة كلمة كلمة كلمة…');
    expect(snippet('  سطر\nتاني  ')).toBe('سطر تاني');
  });
});

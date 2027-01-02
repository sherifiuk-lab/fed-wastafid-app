import { describe, expect, it, vi } from 'vitest';
import { linkInfo } from './info';

const ask = (url: string) =>
  new Request(`https://rontab.com/api/link/info?url=${encodeURIComponent(url)}`);
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const VIDEO = 'https://www.tiktok.com/@koshary/video/7300000000000000001';

describe('linkInfo', () => {
  it('follows a share link and tells the name, the owner and the picture', async () => {
    const fetcher = vi.fn((url: RequestInfo | URL) => {
      const at = url instanceof Request ? url.url : url.toString();
      if (at.startsWith('https://vm.tiktok.com/'))
        return Promise.resolve(new Response(null, { status: 301, headers: { Location: VIDEO } }));
      if (at.startsWith('https://www.tiktok.com/oembed'))
        return Promise.resolve(
          json({
            title: ' كشري ',
            author_name: 'koshary',
            thumbnail_url: 'https://p16.test/a.jpg',
          }),
        );
      return Promise.resolve(new Response('<html>'));
    });
    const res = await linkInfo(ask('https://vm.tiktok.com/ZMabc/'), fetcher);
    await expect(res.json()).resolves.toEqual({
      url: VIDEO,
      title: 'كشري',
      by: 'koshary',
      thumb: 'https://p16.test/a.jpg',
      playable: true,
    });
    expect(res.headers.get('Cache-Control')).toBe('public, max-age=10800');
  });

  it('says when the site does not let it play elsewhere', async () => {
    const res = await linkInfo(ask('https://youtu.be/dQw4w9WgXcQ'), () =>
      Promise.resolve(new Response('Unauthorized', { status: 401 })),
    );
    await expect(res.json()).resolves.toMatchObject({ playable: false });
  });

  it('a site that does not answer costs only the name, and is asked again', async () => {
    const res = await linkInfo(ask(VIDEO), () => Promise.reject(new Error('down')));
    await expect(res.json()).resolves.toMatchObject({ url: VIDEO, title: '', playable: true });
    expect(res.headers.get('Cache-Control')).toBe('no-store');
  });

  it('takes the account from the address when TikTok answers without names', async () => {
    const res = await linkInfo(ask(VIDEO), () => Promise.resolve(json({ version: '1.0' })));
    await expect(res.json()).resolves.toMatchObject({ by: '@koshary', title: '', playable: true });
  });

  it('asks nobody about Facebook, and refuses other sites', async () => {
    const fetcher = vi.fn<typeof fetch>();
    const fb = 'https://www.facebook.com/reel/987654321/';
    await expect((await linkInfo(ask(fb), fetcher)).json()).resolves.toMatchObject({ url: fb });
    for (const bad of [
      'https://evil.example/x',
      'https://tiktok.com.evil.example/x',
      'http://youtu.be/x',
    ])
      expect((await linkInfo(ask(bad), fetcher)).status).toBe(400);
    expect(fetcher).not.toHaveBeenCalled();
  });
});

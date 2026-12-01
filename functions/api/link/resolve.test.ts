import { describe, expect, it, vi } from 'vitest';
import { resolveLink } from './resolve';

const ask = (url: string, method = 'GET') =>
  new Request(`https://rontab.com/api/link/resolve?url=${encodeURIComponent(url)}`, { method });

const redirect = (location: string) =>
  new Response(null, { status: 301, headers: { Location: location } });

describe('resolveLink', () => {
  it('follows a TikTok share link to the video page', async () => {
    const fetcher = vi.fn(() =>
      Promise.resolve(redirect('https://www.tiktok.com/@shop/video/7300000000000000001?_r=1')),
    );
    fetcher.mockResolvedValueOnce(
      redirect('https://www.tiktok.com/@shop/video/7300000000000000001?_r=1'),
    );
    fetcher.mockResolvedValueOnce(new Response('<html>', { status: 200 }));
    const res = await resolveLink(ask('https://vm.tiktok.com/ZMabc/'), fetcher);
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({
      url: 'https://www.tiktok.com/@shop/video/7300000000000000001?_r=1',
    });
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it('reads the real page out of Facebook login redirects', async () => {
    const fetcher = vi.fn(() =>
      Promise.resolve(
        redirect(
          'https://www.facebook.com/login/?next=https%3A%2F%2Fwww.facebook.com%2Fshop%2Fvideos%2F123%2F',
        ),
      ),
    );
    fetcher.mockResolvedValueOnce(
      redirect(
        'https://www.facebook.com/login/?next=https%3A%2F%2Fwww.facebook.com%2Fshop%2Fvideos%2F123%2F',
      ),
    );
    fetcher.mockResolvedValueOnce(new Response('', { status: 200 }));
    const res = await resolveLink(ask('https://www.facebook.com/share/v/1AbCdEf/'), fetcher);
    await expect(res.json()).resolves.toEqual({ url: 'https://www.facebook.com/shop/videos/123/' });
  });

  it('never leaves TikTok and Facebook', async () => {
    const fetcher = vi.fn(() => Promise.resolve(redirect('https://evil.example/x')));
    const res = await resolveLink(ask('https://vm.tiktok.com/ZMabc/'), fetcher);
    await expect(res.json()).resolves.toEqual({ url: 'https://vm.tiktok.com/ZMabc/' });
    // Once as a browser, once as a link preview: neither leaves.
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it('asks as a link preview when Facebook only shows a login page', async () => {
    const fetcher = vi.fn((_url: RequestInfo | URL, init?: RequestInit) => {
      const ua = new Headers(init?.headers).get('User-Agent') ?? '';
      return Promise.resolve(
        ua.startsWith('facebookexternalhit')
          ? new Response(
              '<html><head><meta property="og:url" content="https://www.facebook.com/reel/987654321/?a=1&amp;b=2" /></head></html>',
              { status: 200 },
            )
          : redirect('https://www.facebook.com/login/'),
      );
    });
    const res = await resolveLink(ask('https://www.facebook.com/share/r/1AbCdEf/'), fetcher);
    await expect(res.json()).resolves.toEqual({
      url: 'https://www.facebook.com/reel/987654321/?a=1&b=2',
    });
  });

  it('only accepts share links', async () => {
    const fetcher = vi.fn();
    expect((await resolveLink(ask('https://example.com/'), fetcher)).status).toBe(400);
    expect((await resolveLink(ask('http://vm.tiktok.com/x/'), fetcher)).status).toBe(400);
    expect((await resolveLink(ask('https://vm.tiktok.com/x/', 'POST'), fetcher)).status).toBe(405);
    expect(fetcher).not.toHaveBeenCalled();
  });
});

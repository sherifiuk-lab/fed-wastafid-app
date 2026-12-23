import { describe, expect, it, vi } from 'vitest';
import { latestApp } from './latest';

const github = (body: unknown, status = 200) =>
  vi.fn(() => Promise.resolve(new Response(JSON.stringify(body), { status })));

describe('latest Android app', () => {
  it('reads the newest release: version, notes, size and the site download link', async () => {
    const fetcher = github({
      tag_name: 'app-7',
      name: 'فيد واستفيد 1.0.6',
      body: 'سحوبات أسرع',
      assets: [{ name: 'fed-wastafid.apk', size: 4_200_000 }],
    });
    const res = await latestApp(fetcher);
    await expect(res.json()).resolves.toEqual({
      available: true,
      versionCode: 7,
      versionName: '1.0.6',
      notes: 'سحوبات أسرع',
      bytes: 4_200_000,
      url: 'https://rontab.com/app.apk',
    });
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('*');
  });

  it('says nothing is available before the first release, or when GitHub fails', async () => {
    await expect((await latestApp(github({ message: 'Not Found' }, 404))).json()).resolves.toEqual({
      available: false,
    });
    await expect((await latestApp(github({ tag_name: 'v1', assets: [] }))).json()).resolves.toEqual(
      { available: false },
    );
    const offline = vi.fn(() => Promise.reject(new Error('offline')));
    await expect((await latestApp(offline)).json()).resolves.toEqual({ available: false });
  });

  it('reads the public release page when the API refuses (its hourly limit)', async () => {
    const fetcher = vi.fn((input: RequestInfo | URL) => {
      const url = String(input instanceof Request ? input.url : input);
      if (url.includes('api.github.com'))
        return Promise.resolve(new Response('{}', { status: 403 }));
      if (url.endsWith('.apk'))
        return Promise.resolve(
          new Response('P', { status: 206, headers: { 'Content-Range': 'bytes 0-0/8940033' } }),
        );
      const page = new Response('<title>Release فيد واستفيد 1.0.9 · GitHub</title>');
      Object.defineProperty(page, 'url', {
        value: 'https://github.com/sherifiuk-lab/fed-wastafid-app/releases/tag/app-10',
      });
      return Promise.resolve(page);
    });
    await expect((await latestApp(fetcher)).json()).resolves.toEqual({
      available: true,
      versionCode: 10,
      versionName: '1.0.9',
      notes: '',
      bytes: 8_940_033,
      url: 'https://rontab.com/app.apk',
    });
  });
});

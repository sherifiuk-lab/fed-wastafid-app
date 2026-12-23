import { describe, expect, it, vi } from 'vitest';
import { latestApp } from './latest';

const github = (body: unknown, status = 200) =>
  vi.fn(() => Promise.resolve(new Response(JSON.stringify(body), { status })));

describe('latest Android app', () => {
  it('reads the newest release: version, notes, size and the site download link', async () => {
    const fetcher = github({
      tag_name: 'app-70',
      name: 'فيد واستفيد 1.0.69',
      body: 'سحوبات أسرع',
      assets: [{ name: 'fed-wastafid.apk', size: 4_200_000 }],
    });
    const res = await latestApp(fetcher);
    await expect(res.json()).resolves.toEqual({
      available: true,
      versionCode: 70,
      versionName: '1.0.69',
      notes: 'سحوبات أسرع',
      bytes: 4_200_000,
      url: 'https://rontab.com/app.apk',
    });
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('*');
  });

  const known = { versionCode: 10, versionName: '1.0.9', notes: 'جديد', bytes: 8_940_033 };
  const answer = { available: true, ...known, url: 'https://rontab.com/app.apk' };

  it('answers the known release when GitHub refuses, fails or says something else', async () => {
    const refused = await latestApp(github({ message: 'rate limit' }, 403), known);
    await expect(refused.json()).resolves.toEqual(answer);
    expect(refused.headers.get('Cache-Control')).toBe('public, max-age=60');
    const other = await latestApp(github({ tag_name: 'v1', assets: [] }), known);
    await expect(other.json()).resolves.toEqual(answer);
    const offline = vi.fn(() => Promise.reject(new Error('offline')));
    await expect((await latestApp(offline, known)).json()).resolves.toEqual(answer);
  });

  it('never goes back to an older release than the known one', async () => {
    const older = github({
      tag_name: 'app-9',
      name: 'فيد واستفيد 1.0.8',
      body: '',
      assets: [{ name: 'fed-wastafid.apk', size: 1 }],
    });
    await expect((await latestApp(older, known)).json()).resolves.toEqual(answer);
  });
});

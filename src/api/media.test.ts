import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from './errors';
import { putMediaFile, resolveAdLink } from './media';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('putMediaFile', () => {
  it('PUTs the file to the endpoint with its ticket path and returns the R2 address', async () => {
    vi.stubEnv('VITE_MEDIA_UPLOAD_URL', 'https://rontab.com/api/media/upload');
    const fetchMock = vi.fn(() =>
      Promise.resolve(
        new Response(JSON.stringify({ url: 'https://media.rontab.com/members/a.mp4' })),
      ),
    );
    vi.stubGlobal('fetch', fetchMock);
    const blob = new Blob(['x'], { type: 'video/mp4' });
    await expect(putMediaFile('members/a.mp4', blob)).resolves.toBe(
      'https://media.rontab.com/members/a.mp4',
    );
    expect(fetchMock).toHaveBeenCalledWith(
      'https://rontab.com/api/media/upload?path=members%2Fa.mp4',
      { method: 'PUT', body: blob, headers: { 'Content-Type': 'video/mp4' } },
    );
  });

  it('shows the endpoint message when the upload is refused', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve(
          new Response(JSON.stringify({ error: 'الملف أكبر من 50 ميجا' }), { status: 413 }),
        ),
      ),
    );
    await expect(putMediaFile('members/a.mp4', new Blob(['x']))).rejects.toEqual(
      new ApiError('الملف أكبر من 50 ميجا'),
    );
  });

  it('reports a network problem when the request cannot be sent', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.reject(new TypeError('Failed to fetch'))),
    );
    const err = await putMediaFile('members/a.mp4', new Blob(['x'])).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).kind).toBe('network');
  });
});

describe('resolveAdLink', () => {
  it('asks the endpoint where a TikTok share link goes', async () => {
    vi.stubEnv('VITE_MEDIA_UPLOAD_URL', 'https://rontab.com/api/media/upload');
    const fetchMock = vi.fn(() =>
      Promise.resolve(
        new Response(
          JSON.stringify({ url: 'https://www.tiktok.com/@shop/video/7300000000000000001' }),
        ),
      ),
    );
    vi.stubGlobal('fetch', fetchMock);
    await expect(resolveAdLink('https://vm.tiktok.com/ZMabc/')).resolves.toBe(
      'https://www.tiktok.com/@shop/video/7300000000000000001',
    );
    expect(fetchMock).toHaveBeenCalledWith(
      'https://rontab.com/api/link/resolve?url=https%3A%2F%2Fvm.tiktok.com%2FZMabc%2F',
      { signal: expect.any(AbortSignal) as unknown },
    );
  });

  it('keeps links that need nothing, and the original when the endpoint fails', async () => {
    vi.stubEnv('VITE_MEDIA_UPLOAD_URL', 'https://rontab.com/api/media/upload');
    const fetchMock = vi.fn(() => Promise.reject(new Error('offline')));
    vi.stubGlobal('fetch', fetchMock);
    await expect(resolveAdLink('https://youtu.be/dQw4w9WgXcQ')).resolves.toBe(
      'https://youtu.be/dQw4w9WgXcQ',
    );
    expect(fetchMock).not.toHaveBeenCalled();
    await expect(resolveAdLink('https://fb.watch/abc/')).resolves.toBe('https://fb.watch/abc/');
  });

  it('gives up after the timeout and keeps the share link', async () => {
    vi.stubEnv('VITE_MEDIA_UPLOAD_URL', 'https://rontab.com/api/media/upload');
    vi.stubGlobal(
      'fetch',
      vi.fn(
        (_url: string, init: { signal: AbortSignal }) =>
          new Promise((_resolve, reject) => {
            init.signal.addEventListener('abort', () => {
              reject(new DOMException('timed out', 'TimeoutError'));
            });
          }),
      ),
    );
    const started = Date.now();
    await expect(resolveAdLink('https://vm.tiktok.com/ZMslow/', 50)).resolves.toBe(
      'https://vm.tiktok.com/ZMslow/',
    );
    expect(Date.now() - started).toBeLessThan(2000);
  });
});

import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from './errors';
import { putMediaFile } from './media';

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

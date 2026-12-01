import { afterEach, describe, expect, it, vi } from 'vitest';
import { handleUpload, type Env } from './upload';

const PATH = 'members/0f8fad5b-d9cb-469f-a165-70867728950e.mp4';

function setup(claimStatus = 200, claimBody: unknown = true) {
  const put = vi.fn(() => Promise.resolve({}));
  const env: Env = {
    MEDIA: { put },
    SUPABASE_URL: 'https://db.example.co/',
    SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test',
    MEDIA_PUBLIC_URL: 'https://media.rontab.com',
  };
  const fetchMock = vi.fn(() =>
    Promise.resolve(new Response(JSON.stringify(claimBody), { status: claimStatus })),
  );
  vi.stubGlobal('fetch', fetchMock);
  return { env, put, fetchMock };
}

function upload(path: string, size = 5, method = 'PUT') {
  return new Request(`https://rontab.com/api/media/upload?path=${encodeURIComponent(path)}`, {
    method,
    ...(method === 'PUT'
      ? { body: new Uint8Array(size), headers: { 'Content-Length': String(size) } }
      : {}),
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('media upload endpoint', () => {
  it('claims the ticket with the publishable key, then stores the file in R2', async () => {
    const { env, put, fetchMock } = setup();
    const res = await handleUpload(upload(PATH, 5), env);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ url: `https://media.rontab.com/${PATH}` });
    expect(fetchMock).toHaveBeenCalledWith(
      'https://db.example.co/rest/v1/rpc/claim_media_upload',
      expect.objectContaining({
        method: 'POST',
        headers: { apikey: 'sb_publishable_test', 'Content-Type': 'application/json' },
        body: JSON.stringify({ p_path: PATH, p_bytes: 5, p_mime: 'video/mp4' }),
      }),
    );
    expect(put).toHaveBeenCalledWith(PATH, expect.anything(), {
      httpMetadata: {
        contentType: 'video/mp4',
        cacheControl: 'public, max-age=31536000, immutable',
      },
    });
  });

  it('stores nothing when the database refuses the ticket, and passes its message on', async () => {
    const { env, put } = setup(400, { message: 'إذن الرفع انتهى، جرّب تاني' });
    const res = await handleUpload(upload(PATH), env);
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: 'إذن الرفع انتهى، جرّب تاني' });
    expect(put).not.toHaveBeenCalled();
  });

  it.each([
    'members/../secret.mp4',
    'other/0f8fad5b-d9cb-469f-a165-70867728950e.mp4',
    'members/0f8fad5b-d9cb-469f-a165-70867728950e.html',
    '',
  ])('refuses the path %j without asking the database', async (path) => {
    const { env, put, fetchMock } = setup();
    const res = await handleUpload(upload(path), env);
    expect(res.status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(put).not.toHaveBeenCalled();
  });

  it('works out the size itself when the phone does not send it', async () => {
    const { env, put, fetchMock } = setup();
    const req = new Request(
      `https://rontab.com/api/media/upload?path=${encodeURIComponent(PATH)}`,
      { method: 'PUT', body: new Uint8Array(7) },
    );
    req.headers.delete('Content-Length');
    const res = await handleUpload(req, env);
    expect(res.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({
        body: JSON.stringify({ p_path: PATH, p_bytes: 7, p_mime: 'video/mp4' }),
      }),
    );
    // R2 gets the whole file with a known size.
    expect(put).toHaveBeenCalledWith(PATH, expect.any(ArrayBuffer), expect.anything());
  });

  it('refuses files over 50 MB', async () => {
    const { env, fetchMock } = setup();
    const req = new Request(`https://rontab.com/api/media/upload?path=${PATH}`, {
      method: 'PUT',
      body: 'x',
      headers: { 'Content-Length': String(50 * 1024 * 1024 + 1) },
    });
    const res = await handleUpload(req, env);
    expect(res.status).toBe(413);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('answers the CORS preflight and refuses other methods', async () => {
    const { env } = setup();
    const pre = await handleUpload(upload(PATH, 0, 'OPTIONS'), env);
    expect(pre.status).toBe(204);
    expect(pre.headers.get('Access-Control-Allow-Origin')).toBe('*');
    expect((await handleUpload(upload(PATH, 0, 'GET'), env)).status).toBe(405);
  });
});

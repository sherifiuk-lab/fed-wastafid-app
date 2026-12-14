// @vitest-environment node
// Cloudflare runs plain web APIs, not a browser page: so do these tests.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { handleImage, HEIGHT, PAINTER, WIDTH, WRITER, type Env } from './image';

const TICKET = '0f8fad5b-d9cb-469f-a165-70867728950e';
const JPEG = btoa('\xff\xd8\xff\xe0fake-jpeg');

function setup({
  kind = 'create',
  writer = { response: { ok: true, prompt: 'A cup of coffee by a rainy window' } },
  painter = { image: JPEG },
}: { kind?: string | null; writer?: unknown; painter?: unknown } = {}) {
  const calls: { fn: string; body: unknown }[] = [];
  const fetchMock = vi.fn((url: string, init: RequestInit) => {
    const fn = url.split('/rpc/')[1] ?? '';
    calls.push({ fn, body: JSON.parse(init.body as string) });
    if (fn === 'claim_ai_image')
      return Promise.resolve(
        kind
          ? new Response(JSON.stringify(kind), { status: 200 })
          : new Response(JSON.stringify({ message: 'إذن الصورة انتهى، جرّب تاني' }), {
              status: 400,
            }),
      );
    return Promise.resolve(new Response('true', { status: 200 }));
  });
  vi.stubGlobal('fetch', fetchMock);
  const run = vi.fn((model: string, ...inputs: unknown[]) => {
    expect(inputs).toHaveLength(1);
    if (model === WRITER) return Promise.resolve(writer);
    if (model === PAINTER) {
      if (painter instanceof Error) return Promise.reject(painter);
      return Promise.resolve(painter);
    }
    return Promise.reject(new Error('unknown model'));
  });
  const env: Env = {
    AI: { run },
    SUPABASE_URL: 'https://db.example.co/',
    SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test',
  };
  return { env, run, calls };
}

function ask(fields: Record<string, string | Blob>, method = 'POST') {
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) form.append(k, v);
  return new Request('https://rontab.com/api/ai/image', {
    method,
    ...(method === 'POST' ? { body: form } : {}),
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('AI picture endpoint', () => {
  it('claims the ticket, writes an English prompt, draws in the feed shape, counts it', async () => {
    const { env, run, calls } = setup();
    const res = await handleImage(ask({ ticket: TICKET, prompt: 'فنجان قهوة وقت المطر' }), env);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('image/jpeg');
    expect(new Uint8Array(await res.arrayBuffer()).slice(0, 2)).toEqual(new Uint8Array([255, 216]));
    expect(calls.map((c) => c.fn)).toEqual(['claim_ai_image', 'ai_image_done']);
    expect(calls[0]?.body).toEqual({ p_ticket: TICKET });

    const [writerModel, writerInput] = run.mock.calls[0] ?? [];
    expect(writerModel).toBe(WRITER);
    expect(JSON.stringify(writerInput)).toContain('فنجان قهوة وقت المطر');
    const [painterModel, painterInput] = run.mock.calls[1] ?? [];
    expect(painterModel).toBe(PAINTER);
    const { body, contentType } = (
      painterInput as { multipart: { body: ReadableStream; contentType: string } }
    ).multipart;
    const sent = await new Response(body, { headers: { 'content-type': contentType } }).formData();
    expect(sent.get('prompt')).toBe('A cup of coffee by a rainy window');
    expect(sent.get('width')).toBe(String(WIDTH));
    expect(sent.get('height')).toBe(String(HEIGHT));
    expect(sent.get('input_image_0')).toBeNull();
    expect(WIDTH / HEIGHT).toBe(4 / 5);
  });

  it('changes the given photo for an edit ticket', async () => {
    const { env, run } = setup({
      kind: 'edit',
      writer: { response: '{"ok": true, "prompt": "Make it night, keep the rest"}' },
    });
    const photo = new Blob([new Uint8Array([255, 216, 255])], { type: 'image/jpeg' });
    const res = await handleImage(
      ask({ ticket: TICKET, prompt: 'خليها بالليل', image: photo }),
      env,
    );
    expect(res.status).toBe(200);
    const { body, contentType } = (
      run.mock.calls[1]?.[1] as {
        multipart: { body: ReadableStream; contentType: string };
      }
    ).multipart;
    const sent = await new Response(body, { headers: { 'content-type': contentType } }).formData();
    expect(sent.get('prompt')).toBe('Make it night, keep the rest');
    expect(sent.get('input_image_0')).toHaveProperty('size', 3);
  });

  it('says no to a used ticket before any drawing', async () => {
    const { env, run } = setup({ kind: null });
    const res = await handleImage(ask({ ticket: TICKET, prompt: 'قطة' }), env);
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: 'إذن الصورة انتهى، جرّب تاني' });
    expect(run).not.toHaveBeenCalled();
  });

  it('refuses what is not fit for the app, and does not count it', async () => {
    const { env, run, calls } = setup({ writer: { response: { ok: false } } });
    const res = await handleImage(ask({ ticket: TICKET, prompt: 'حاجة مش لايقة' }), env);
    expect(res.status).toBe(422);
    expect(await res.json()).toEqual({ error: 'مينفعش نعمل الصورة دي، جرّب وصف تاني' });
    expect(run).toHaveBeenCalledTimes(1);
    expect(calls.map((c) => c.fn)).toEqual(['claim_ai_image']);
  });

  it('says so when Cloudflare is busy or the day is used up, without counting it', async () => {
    const { env, calls } = setup({ painter: new Error('3036: daily free allocation') });
    const res = await handleImage(ask({ ticket: TICKET, prompt: 'قطة' }), env);
    expect(res.status).toBe(503);
    expect(calls.map((c) => c.fn)).toEqual(['claim_ai_image']);
  });

  it('checks the request before using the ticket', async () => {
    const { env, calls } = setup();
    expect((await handleImage(ask({ ticket: 'nope', prompt: 'قطة' }), env)).status).toBe(400);
    expect((await handleImage(ask({ ticket: TICKET, prompt: '  ' }), env)).status).toBe(400);
    expect((await handleImage(ask({ ticket: TICKET, prompt: 'ق'.repeat(601) }), env)).status).toBe(
      400,
    );
    expect((await handleImage(ask({}, 'GET'), env)).status).toBe(405);
    expect((await handleImage(ask({}, 'OPTIONS'), env)).status).toBe(204);
    expect(calls).toHaveLength(0);
  });

  it('needs the photo for an edit', async () => {
    const { env } = setup({ kind: 'edit' });
    const res = await handleImage(ask({ ticket: TICKET, prompt: 'خليها بالليل' }), env);
    expect(res.status).toBe(400);
  });
});

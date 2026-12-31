// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { handleLive, sign, type Env } from './[action]';

const TICKET = '0f8fad5b-d9cb-469f-a165-70867728950e';
const env: Env = {
  SUPABASE_URL: 'https://db.example.co/',
  SUPABASE_PUBLISHABLE_KEY: 'pub',
  LIVE_APP_ID: 'app',
  LIVE_APP_SECRET: 'top-secret',
};
const OFFER = { type: 'offer', sdp: 'v=0 from-sfu' };

let calls: { url: string; method: string; body: Record<string, unknown> | null; auth: string }[];
let kind: string;
let sfuError: boolean;

beforeEach(() => {
  calls = [];
  kind = 'host';
  sfuError = false;
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  vi.stubGlobal('fetch', (url: string, init: RequestInit) => {
    const headers = new Headers(init.headers);
    calls.push({
      url,
      method: init.method ?? 'GET',
      body: init.body ? (JSON.parse(init.body as string) as Record<string, unknown>) : null,
      auth: headers.get('Authorization') ?? '',
    });
    const json = (x: unknown) => Promise.resolve(new Response(JSON.stringify(x)));
    if (url.endsWith('claim_live_ticket'))
      return json({ kind, session: 'host-session', mids: ['0', '1'] });
    if (url.includes('/rpc/')) return json(null);
    if (url.endsWith('/sessions/new')) return json({ sessionId: 'new-session' });
    if (sfuError) return json({ tracks: [{ errorCode: 'not_found_error' }] });
    return json({ sessionDescription: OFFER, tracks: [] });
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const post = async (action: string, body: unknown, e: Env = env) => {
  const res = await handleLive(
    new Request(`https://x.test/api/live/${action}`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
    e,
    action,
  );
  return { status: res.status, body: (await res.json()) as Record<string, unknown> };
};
const tracks = [
  { mid: '1', kind: 'video' },
  { mid: '0', kind: 'audio' },
];

describe('live function', () => {
  it('publishes the host and tells the database, without leaking the secret', async () => {
    const r = await post('publish', { ticket: TICKET, sdp: 'v=0 mine', tracks });
    expect(r).toEqual({ status: 200, body: { sdp: OFFER.sdp } });
    const push = calls.find((c) => c.url.endsWith('/new-session/tracks/new'));
    expect(push?.auth).toBe('Bearer top-secret');
    expect(push?.body?.tracks).toEqual([
      { location: 'local', mid: '0', trackName: 'audio' },
      { location: 'local', mid: '1', trackName: 'video' },
    ]);
    expect(calls.at(-1)?.body).toEqual({
      p_ticket: TICKET,
      p_session: 'new-session',
      p_mids: ['0', '1'],
    });
  });

  it("pulls the host's tracks for a viewer, whose answer must carry the signature", async () => {
    kind = 'watch';
    const r = await post('watch', { ticket: TICKET });
    expect(r.body).toEqual({ sdp: OFFER.sdp, session: await sign(env, 'new-session') });
    expect(calls.at(-1)?.body?.tracks).toEqual([
      { location: 'remote', sessionId: 'host-session', trackName: 'audio' },
      { location: 'remote', sessionId: 'host-session', trackName: 'video' },
    ]);
    expect((await post('answer', { session: r.body.session, sdp: 'v=0 a' })).status).toBe(200);
    expect(calls.at(-1)).toMatchObject({ method: 'PUT' });
    const before = calls.length;
    expect((await post('answer', { session: 'host-session.bad', sdp: 'v=0 a' })).status).toBe(403);
    expect(calls).toHaveLength(before);
  });

  it('refuses a ticket of another kind, bad input, and a failing track', async () => {
    kind = 'watch';
    expect((await post('publish', { ticket: TICKET, sdp: 'v=0', tracks })).status).toBe(403);
    expect((await post('close', { ticket: TICKET })).status).toBe(403);
    expect((await post('watch', { ticket: 'x' })).status).toBe(400);
    expect((await post('constructor', {})).status).toBe(404);
    sfuError = true;
    expect((await post('watch', { ticket: TICKET })).status).toBe(502);
  });

  it("takes a viewer's microphone, sound only, and gives it to the others", async () => {
    kind = 'speak';
    const r = await post('speak', { ticket: TICKET, sdp: 'v=0 mic', tracks });
    expect(r).toEqual({ status: 200, body: { sdp: OFFER.sdp } });
    expect(calls.find((c) => c.url.endsWith('/tracks/new'))?.body?.tracks).toEqual([
      { location: 'local', mid: '0', trackName: 'audio' },
    ]);
    expect(calls.at(-1)?.url).toMatch(/live_spoke$/);
    expect(calls.at(-1)?.body).toEqual({ p_ticket: TICKET, p_session: 'new-session' });
    // The microphone's ticket opens nothing else.
    expect((await post('publish', { ticket: TICKET, sdp: 'v=0', tracks })).status).toBe(403);
    expect((await post('hear', { ticket: TICKET })).status).toBe(403);
    kind = 'hear';
    expect((await post('hear', { ticket: TICKET })).status).toBe(200);
    expect(calls.at(-1)?.body?.tracks).toEqual([
      { location: 'remote', sessionId: 'host-session', trackName: 'audio' },
    ]);
  });

  it('cuts a broadcast for the admin', async () => {
    kind = 'close';
    expect((await post('close', { ticket: TICKET })).status).toBe(200);
    expect(calls.at(-1)).toMatchObject({
      method: 'PUT',
      body: { tracks: [{ mid: '0' }, { mid: '1' }], force: true },
    });
  });

  it('says so while the secrets are not set', async () => {
    const off: Env = { SUPABASE_URL: env.SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY: 'pub' };
    expect((await post('watch', { ticket: TICKET }, off)).status).toBe(503);
    expect((await post('status', {}, off)).body).toEqual({
      ready: false,
      missing: ['LIVE_APP_ID', 'LIVE_APP_SECRET'],
    });
    const half: Env = { ...off, LIVE_APP_ID: ' app\n' };
    expect((await post('status', {}, half)).body).toEqual({
      ready: false,
      missing: ['LIVE_APP_SECRET'],
    });
    expect(calls).toHaveLength(0);
  });

  it('looks at a still, and the second bad one cuts the broadcast', async () => {
    kind = 'look';
    let said = 'warn';
    const plain = globalThis.fetch;
    vi.stubGlobal('fetch', (url: string, init: RequestInit) =>
      url.endsWith('live_looked')
        ? Promise.resolve(new Response(JSON.stringify(said)))
        : plain(url, init),
    );
    const AI = { run: () => Promise.resolve({ answers: { sexual: { noul: 0.99 } } }) };
    const look = () =>
      handleLive(
        new Request('https://rontab.com/api/live/look', {
          method: 'POST',
          body: JSON.stringify({ ticket: TICKET, image: 'AQID' }),
        }),
        { ...env, AI },
        'look',
      );
    expect(await (await look()).json()).toEqual({ result: 'warn' });
    expect(calls.some((c) => c.url.endsWith('/tracks/close'))).toBe(false);
    said = 'stop';
    expect(await (await look()).json()).toEqual({ result: 'stop' });
    expect(calls.some((c) => c.url.endsWith('host-session/tracks/close'))).toBe(true);
  });
});

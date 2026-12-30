import { afterEach, describe, expect, it, vi } from 'vitest';
import { handleScan, type Env } from './scan';

const TICKET = '0f8fad5b-d9cb-469f-a165-70867728950e';
const file = (key: string) => ({ key, size: 7, uploaded: new Date('2026-12-01T00:00:00Z') });

function setup(status = 200) {
  const list = vi
    .fn()
    .mockResolvedValueOnce({ objects: [file('a')], truncated: true, cursor: 'next' })
    .mockResolvedValueOnce({ objects: [file('b')], truncated: false });
  const env: Env = {
    MEDIA: { list },
    SUPABASE_URL: 'https://db.example.co',
    SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test',
  };
  const bodies: unknown[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((_url: string, init: RequestInit) => {
      bodies.push(JSON.parse(init.body as string));
      return Promise.resolve(new Response(null, { status }));
    }),
  );
  return { env, list, bodies };
}
const ask = (ticket: string) =>
  new Request('https://rontab.com/api/media/scan', {
    method: 'POST',
    body: JSON.stringify({ ticket }),
  });

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('media scan endpoint', () => {
  it('hands every page to the database and ends the scan on the last', async () => {
    const { env, list, bodies } = setup();
    const res = await handleScan(ask(TICKET), env);
    expect(await res.json()).toEqual({ files: 2, cursor: null });
    expect(list).toHaveBeenLastCalledWith({ limit: 1000, cursor: 'next' });
    expect(bodies).toEqual([
      { p_ticket: TICKET, p_files: [], p_done: false },
      {
        p_ticket: TICKET,
        p_files: [{ path: 'a', bytes: 7, at: '2026-12-01T00:00:00.000Z' }],
        p_done: false,
      },
      {
        p_ticket: TICKET,
        p_files: [{ path: 'b', bytes: 7, at: '2026-12-01T00:00:00.000Z' }],
        p_done: true,
      },
    ]);
  });

  it('a wrong ticket never reaches the files', async () => {
    const { env, list } = setup(400);
    expect((await handleScan(ask(TICKET), env)).status).toBe(403);
    expect((await handleScan(ask('x'), env)).status).toBe(400);
    expect(list).not.toHaveBeenCalled();
  });
});

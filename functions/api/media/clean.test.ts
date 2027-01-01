import { afterEach, describe, expect, it, vi } from 'vitest';
import { handleClean, type Env } from './clean';
import { handleFile } from './file';

const TICKET = '0f8fad5b-d9cb-469f-a165-70867728950e';
const PATH = `members/${TICKET}.mp4`;

function setup(answers: (string[] | null)[]) {
  const remove = vi.fn(() => Promise.resolve());
  const env: Env = {
    MEDIA: { delete: remove },
    SUPABASE_URL: 'https://db.example.co',
    SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test',
  };
  const done: unknown[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((_url: string, init: RequestInit) => {
      done.push((JSON.parse(init.body as string) as { p_done: unknown }).p_done);
      const answer = answers.shift() ?? null;
      return Promise.resolve(
        new Response(JSON.stringify(answer), { status: answer === null ? 400 : 200 }),
      );
    }),
  );
  return { env, remove, done };
}
const ask = (body: unknown) =>
  new Request('https://rontab.com/api/media/clean', { method: 'POST', body: JSON.stringify(body) });

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('media clean endpoint', () => {
  it("deletes only the database's list, then reports it", async () => {
    const { env, remove, done } = setup([[PATH, '../secrets'], []]);
    const res = await handleClean(ask({ ticket: TICKET, paths: ['admin/x'] }), env);
    expect(await res.json()).toEqual({ files: 1, left: 0 });
    expect(remove).toHaveBeenCalledExactlyOnceWith([PATH]);
    expect(done).toEqual([[], [PATH]]);
  });

  it('deletes nothing while the cleanup is off or the ticket is wrong', async () => {
    const { env, remove } = setup([null]);
    expect((await handleClean(ask({ ticket: TICKET }), env)).status).toBe(403);
    expect((await handleClean(ask({ ticket: 'x' }), env)).status).toBe(400);
    expect(remove).not.toHaveBeenCalled();
  });
});

describe('media file endpoint', () => {
  it('sends an uploaded file to be saved, and nothing else', async () => {
    const get = vi.fn(() =>
      Promise.resolve({ body: new Response('x').body ?? new ReadableStream(), size: 1 }),
    );
    const file = (path: string) =>
      handleFile(new Request(`https://rontab.com/api/media/file?path=${path}`), { MEDIA: { get } });
    const res = await file(PATH);
    expect(res.headers.get('Content-Disposition')).toBe('attachment; filename="khatra.mp4"');
    // The app mixes sounds it reads from here.
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('*');
    expect((await file('live/other.mp4')).status).toBe(404);
    expect(get).toHaveBeenCalledTimes(1);
  });
});

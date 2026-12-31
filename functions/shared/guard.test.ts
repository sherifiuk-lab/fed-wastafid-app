import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { guardPicture, JUDGE, lookAt, REFUSED, SECOND } from './guard';
import { handleLook } from '../api/media/look';

const DB = { SUPABASE_URL: 'https://db.example.co/', SUPABASE_PUBLISHABLE_KEY: 'pub' };
const PATH = 'members/0f8fad5b-d9cb-469f-a165-70867728950e.jpg';
const PIC = new Uint8Array([1, 2, 3]);
const says = (p: number) => ({
  run: vi.fn(() => Promise.resolve({ answers: { sexual: { noul: p } } })),
});

let asked: string[];
let may: string;
beforeEach(() => {
  asked = [];
  may = 'look';
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  vi.stubGlobal('fetch', (url: string) => {
    asked.push(url.split('/').pop() ?? '');
    return Promise.resolve(new Response(JSON.stringify(url.endsWith('media_look') ? may : null)));
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('lookAt', () => {
  it('sends the picture inside the question and reads the probability', async () => {
    const ai = says(0.9);
    expect(await lookAt(ai, PIC, 'image/jpeg')).toEqual({ bad: true, by: JUDGE });
    expect(ai.run).toHaveBeenCalledWith(
      JUDGE,
      expect.objectContaining({ images: ['data:image/jpeg;base64,AQID'] }),
    );
    expect(await lookAt(says(0.6), PIC, 'image/jpeg')).toEqual({ bad: false, by: JUDGE });
  });

  it('asks the second model when the first fails, and gives up quietly', async () => {
    const run = vi.fn((model: string) =>
      model === JUDGE
        ? Promise.reject(new Error('busy'))
        : Promise.resolve({ choices: [{ message: { content: 'Yes.' } }] }),
    );
    expect(await lookAt({ run }, PIC, 'image/png')).toEqual({ bad: true, by: SECOND });
    expect(
      await lookAt({ run: () => Promise.reject(new Error('x')) }, PIC, 'image/png'),
    ).toBeNull();
    expect(await lookAt(undefined, PIC, 'image/png')).toBeNull();
    expect(await lookAt(says(1), PIC, 'video/mp4')).toBeNull();
  });
});

describe('guardPicture', () => {
  it('refuses a bad picture and says so to the database', async () => {
    expect(await guardPicture({ ...DB, AI: says(1) }, PATH, PIC, 'image/jpeg')).toBe(REFUSED);
    expect(asked).toEqual(['media_look', 'media_refused']);
  });
  it('lets a good one, a busy AI and a check turned off through', async () => {
    expect(await guardPicture({ ...DB, AI: says(0) }, PATH, PIC, 'image/jpeg')).toBeNull();
    expect(await guardPicture(DB, PATH, PIC, 'image/jpeg')).toBeNull();
    may = 'off';
    const ai = says(1);
    expect(await guardPicture({ ...DB, AI: ai }, PATH, PIC, 'image/jpeg')).toBeNull();
    expect(ai.run).not.toHaveBeenCalled();
  });
  it('does not look for a path that is not fresh', async () => {
    may = 'no';
    const ai = says(0);
    expect(await guardPicture({ ...DB, AI: ai }, PATH, PIC, 'image/jpeg')).toContain('انتهى');
    expect(ai.run).not.toHaveBeenCalled();
  });
});

describe('/api/media/look', () => {
  const post = (path: string, body: BodyInit = PIC) =>
    new Request(`https://rontab.com/api/media/look?path=${path}`, { method: 'POST', body });
  it('answers for the stills of a video', async () => {
    const video = PATH.replace('jpg', 'mp4');
    expect((await handleLook(post(video), { ...DB, AI: says(0) })).status).toBe(200);
    expect((await handleLook(post(video), { ...DB, AI: says(1) })).status).toBe(422);
    expect((await handleLook(post('admin/x.mp4'), DB)).status).toBe(400);
  });
  it('tells the admin whether the check works', async () => {
    const get = () => new Request('https://rontab.com/api/media/look');
    const ok = await handleLook(get(), { ...DB, AI: says(0) });
    expect(await ok.json()).toEqual({ by: JUDGE });
    expect(await (await handleLook(get(), DB)).json()).toEqual({ by: null });
  });
});

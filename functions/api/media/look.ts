/**
 * POST /api/media/look?path=members/<uuid>.mp4  (Cloudflare Pages Function)
 *   A few stills of a video on one JPEG, sent by the app before the video itself.
 *   -> 200 {ok: true}, or 422 {error} and the path can't be used any more.
 * GET /api/media/look
 *   Is the check working? {by: <the model that answered> | null}. Asked by the admin's page;
 *   kept for an hour, so asking costs nothing.
 */
import { guardPicture, lookAt, MAX_LOOK, REFUSED, type AiBinding } from '../../shared/guard';

export interface Env {
  AI?: AiBinding;
  SUPABASE_URL: string;
  SUPABASE_PUBLISHABLE_KEY: string;
}

const PATH_RE = /^members\/[0-9a-f-]{36}\.[a-z0-9]{2,4}$/;
/** A plain grey picture, to try the check with. */
const SAMPLE =
  'iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAIAAAAlC+aJAAAAUElEQVR42u3PMQ0AAAgDsPkXwMODVCRwkzSpgaamX4uAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAwGUB95YRtOwqSUQAAAAASUVORK5CYII=';

const CORS = {
  // The path itself is the permission, so the site and the Android/iOS app may call.
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Max-Age': '86400',
};

function reply(status: number, body: Record<string, unknown>, cache = 'no-store'): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...CORS,
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': cache,
    },
  });
}

async function health(env: Env): Promise<Response> {
  // Only on Cloudflare; test runners have none.
  const cache = (globalThis as { caches?: { default?: Cache } }).caches?.default;
  const key = 'https://rontab.com/api/media/look?health=1';
  const kept = await cache?.match(key).catch(() => undefined);
  if (kept) return kept;
  const bytes = Uint8Array.from(atob(SAMPLE), (c) => c.charCodeAt(0));
  const verdict = await lookAt(env.AI, bytes, 'image/png');
  const res = reply(
    200,
    { by: verdict?.by ?? null },
    `public, max-age=${verdict ? '3600' : '300'}`,
  );
  await cache?.put(key, res.clone()).catch(() => undefined);
  return res;
}

export async function handleLook(request: Request, env: Env): Promise<Response> {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (request.method === 'GET') return health(env);
  if (request.method !== 'POST') return reply(405, { error: 'method not allowed' });
  const path = new URL(request.url).searchParams.get('path') ?? '';
  if (!PATH_RE.test(path)) return reply(400, { error: 'نوع الملف غير مدعوم' });
  const bytes = new Uint8Array(await request.arrayBuffer());
  if (bytes.length === 0 || bytes.length > MAX_LOOK) return reply(400, { error: 'الملف فاضي' });
  const error = await guardPicture(env, path, bytes, 'image/jpeg');
  return error ? reply(error === REFUSED ? 422 : 403, { error }) : reply(200, { ok: true });
}

export const onRequest = (context: { request: Request; env: Env }): Promise<Response> =>
  handleLook(context.request, context.env);

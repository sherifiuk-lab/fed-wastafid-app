/**
 * PUT /api/media/upload?path=members/<uuid>.mp4  (Cloudflare Pages Function)
 *
 * Stores one ad photo or video in the R2 bucket. The permission is the one-time path the
 * database handed out (request_ad_upload / admin_request_upload): we ask the database to
 * claim it (claim_media_upload, called with the public publishable key) and only then write
 * the file. Members' pictures are looked at first (functions/shared/guard.ts).
 * No secret key is involved. Settings live in wrangler.toml.
 */

import { guardPicture, MAX_LOOK, REFUSED, type AiBinding } from '../../shared/guard';

interface R2PutOptions {
  httpMetadata?: { contentType?: string; cacheControl?: string };
}

export interface MediaBucket {
  put(
    key: string,
    value: ReadableStream | ArrayBuffer | null,
    options?: R2PutOptions,
  ): Promise<unknown>;
}

export interface Env {
  AI?: AiBinding;
  MEDIA: MediaBucket;
  SUPABASE_URL: string;
  SUPABASE_PUBLISHABLE_KEY: string;
  MEDIA_PUBLIC_URL: string;
}

export const MAX_BYTES = 50 * 1024 * 1024;

/** The content type is decided by the extension, never by the uploader. */
export const TYPES: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  gif: 'image/gif',
  mp4: 'video/mp4',
  m4v: 'video/mp4',
  webm: 'video/webm',
  mov: 'video/quicktime',
  mkv: 'video/x-matroska',
  ogv: 'video/ogg',
  '3gp': 'video/3gpp',
  // «🎵 أضف صوت»: the database takes these for admin paths only.
  mp3: 'audio/mpeg',
  m4a: 'audio/mp4',
};

/** The pictures the check can read; a GIF or a video sends stills first (look.ts). */
const LOOK_RE = /^image\/(jpeg|png|webp)$/;

const PATH_RE = /^(members|admin)\/[0-9a-f-]{36}\.([a-z0-9]{2,4})$/;

const CORS = {
  // The path itself is the permission, so any origin (the site, the Android/iOS app) may call.
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'PUT, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Max-Age': '86400',
};

function reply(status: number, body: Record<string, string>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...CORS,
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

/** Asks the database to use up the ticket. Returns an error text, or null when allowed. */
async function claim(env: Env, path: string, bytes: number, mime: string): Promise<string | null> {
  let res: Response;
  try {
    res = await fetch(`${env.SUPABASE_URL.replace(/\/$/, '')}/rest/v1/rpc/claim_media_upload`, {
      method: 'POST',
      headers: { apikey: env.SUPABASE_PUBLISHABLE_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_path: path, p_bytes: bytes, p_mime: mime }),
    });
  } catch {
    return 'تعذر الاتصال، جرّب تاني';
  }
  if (res.ok) return null;
  const err = (await res.json().catch(() => null)) as { message?: unknown } | null;
  return typeof err?.message === 'string' && err.message
    ? err.message
    : 'إذن الرفع انتهى، جرّب تاني';
}

export async function handleUpload(request: Request, env: Env): Promise<Response> {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (request.method !== 'PUT') return reply(405, { error: 'method not allowed' });

  const path = new URL(request.url).searchParams.get('path') ?? '';
  const match = PATH_RE.exec(path);
  const type = match?.[2] ? TYPES[match[2]] : undefined;
  if (!match || !type) return reply(400, { error: 'نوع الملف غير مدعوم' });

  let bytes = Number(request.headers.get('Content-Length') ?? 'NaN');
  if (bytes > MAX_BYTES) return reply(413, { error: 'الملف أكبر من 50 ميجا' });
  // Some phones and newer HTTP versions don't send the size; R2 needs it, so read the file.
  let body: ReadableStream | ArrayBuffer | null = request.body;
  if (!Number.isFinite(bytes) || bytes < 1) {
    body = await request.arrayBuffer();
    bytes = body.byteLength;
  }
  if (bytes < 1) return reply(411, { error: 'الملف فاضي' });
  if (bytes > MAX_BYTES) return reply(413, { error: 'الملف أكبر من 50 ميجا' });

  if (path.startsWith('members/') && LOOK_RE.test(type) && bytes <= MAX_LOOK) {
    if (!(body instanceof ArrayBuffer)) body = await request.arrayBuffer();
    const no = await guardPicture(env, path, new Uint8Array(body), type);
    if (no) return reply(no === REFUSED ? 422 : 403, { error: no });
  }

  const refused = await claim(env, path, bytes, type);
  if (refused) return reply(403, { error: refused });

  await env.MEDIA.put(path, body, {
    httpMetadata: { contentType: type, cacheControl: 'public, max-age=31536000, immutable' },
  });
  return reply(200, { url: `${env.MEDIA_PUBLIC_URL.replace(/\/$/, '')}/${path}` });
}

export const onRequest = (context: { request: Request; env: Env }): Promise<Response> =>
  handleUpload(context.request, context.env);

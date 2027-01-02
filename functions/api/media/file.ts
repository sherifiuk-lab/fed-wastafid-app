/**
 * GET /api/media/file?path=members/<uuid>.mp4  (Cloudflare Pages Function)
 *
 * The same public file as media.rontab.com, but the browser saves it instead of playing it:
 * «حمّلها» on a خاطرة that is about to go. The app also reads sounds through it («🎵 أضف صوت»): mixing
 * one into a video needs the CORS header.
 */

interface Stored {
  body: ReadableStream;
  size: number;
  httpMetadata?: { contentType?: string };
}

export interface Env {
  MEDIA: { get(key: string): Promise<Stored | null> };
}

const PATH_RE = /^(?:members|admin)\/[0-9a-f-]{36}\.([a-z0-9]{2,4})$/;

export async function handleFile(request: Request, env: Env): Promise<Response> {
  if (request.method !== 'GET') return new Response('method not allowed', { status: 405 });
  const path = new URL(request.url).searchParams.get('path') ?? '';
  const ext = PATH_RE.exec(path)?.[1];
  const file = ext ? await env.MEDIA.get(path) : null;
  if (!file) return new Response('not found', { status: 404 });
  return new Response(file.body, {
    headers: {
      'Content-Type': file.httpMetadata?.contentType ?? 'application/octet-stream',
      'Content-Length': String(file.size),
      'Content-Disposition': `attachment; filename="khatra.${ext ?? 'bin'}"`,
      'Access-Control-Allow-Origin': '*',
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'no-store',
    },
  });
}

export const onRequest = (context: { request: Request; env: Env }): Promise<Response> =>
  handleFile(context.request, context.env);

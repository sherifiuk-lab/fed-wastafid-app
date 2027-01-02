/**
 * GET /api/link/info?url=https://vm.tiktok.com/ZMabc/  (Cloudflare Pages Function)
 *
 * A video a member shares in «خواطر»: its own address (share links are followed, see resolve.ts) and,
 * where the site tells everyone (TikTok and YouTube, their oEmbed pages), its name, its owner and a
 * still picture. Facebook and Instagram tell only apps with Meta's permission. `playable` is false
 * when the site says that the video is gone, private or not to be shown elsewhere. Nothing stored.
 */
import { resolveLink } from './resolve';

const SITES =
  /^https:\/\/([a-z0-9-]+\.)*(youtube\.com|youtu\.be|tiktok\.com|facebook\.com|fb\.watch|instagram\.com)\//i;
const SHARE =
  /^https:\/\/(vm\.tiktok\.com|vt\.tiktok\.com|(www\.|m\.)?tiktok\.com\/t|fb\.watch|(www\.|m\.|web\.)?facebook\.com\/share)\//i;
const TIMEOUT_MS = 4000;

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Max-Age': '86400',
};

function reply(status: number, body: object, cache = 'no-store'): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': cache },
  });
}

const text = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

function oembed(url: string): string | null {
  const host = new URL(url).hostname.toLowerCase();
  if (/(^|\.)tiktok\.com$/.test(host))
    return `https://www.tiktok.com/oembed?url=${encodeURIComponent(url)}`;
  if (/(^|\.)(youtube\.com|youtu\.be)$/.test(host))
    return `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(url)}`;
  return null;
}

export async function linkInfo(request: Request, fetcher: typeof fetch = fetch): Promise<Response> {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (request.method !== 'GET') return reply(405, { error: 'method not allowed' });
  let url = new URL(request.url).searchParams.get('url') ?? '';
  if (!SITES.test(url) || url.length > 500) return reply(400, { error: 'unsupported link' });

  if (SHARE.test(url)) {
    const ask = new URL('/api/link/resolve', request.url);
    ask.searchParams.set('url', url);
    const found = (await (await resolveLink(new Request(ask), fetcher)).json()) as { url?: string };
    if (found.url) url = found.url;
  }
  // TikTok no longer fills its answer (January 2027): the account is in the address itself.
  const by = /tiktok\.com\/(@[\w.-]{2,40})\//i.exec(url)?.[1] ?? '';
  const info = { url, title: '', by, thumb: '', playable: true };
  const page = oembed(url);
  if (!page) return reply(200, info, 'public, max-age=10800');
  try {
    const res = await fetcher(page, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if ([400, 401, 404].includes(res.status))
      return reply(200, { ...info, playable: false }, 'public, max-age=600');
    if (!res.ok) return reply(200, info);
    const d = (await res.json()) as Record<string, unknown>;
    const thumb = text(d.thumbnail_url, 2000);
    return reply(
      200,
      {
        ...info,
        title: text(d.title, 200),
        by: text(d.author_name, 80) || by,
        thumb: thumb.startsWith('https://') ? thumb : '',
      },
      // Not longer: TikTok's pictures have addresses that end.
      'public, max-age=10800',
    );
  } catch {
    // The player still works without a name.
    return reply(200, info);
  }
}

interface EdgeCache {
  match(key: Request): Promise<Response | undefined>;
  put(key: Request, value: Response): Promise<void>;
}

/** Every phone that shows the post asks: one answer for all of them while it lasts. */
async function cached(request: Request): Promise<Response> {
  const cache = (globalThis as { caches?: { default?: EdgeCache } }).caches?.default;
  if (!cache || request.method !== 'GET') return linkInfo(request);
  const key = new Request(request.url, { method: 'GET' });
  const hit = await cache.match(key);
  if (hit) return hit;
  const res = await linkInfo(request);
  if (res.headers.get('Cache-Control') !== 'no-store')
    await cache.put(key, res.clone()).catch(() => undefined);
  return res;
}

export const onRequest = (context: { request: Request }): Promise<Response> =>
  cached(context.request);

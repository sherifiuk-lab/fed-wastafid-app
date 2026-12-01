/**
 * GET /api/link/resolve?url=https://vm.tiktok.com/ZMabc/  (Cloudflare Pages Function)
 *
 * Share links from the TikTok and Facebook apps (vm.tiktok.com/…, facebook.com/share/v/…,
 * fb.watch/…) only say which video they mean after a redirect, and the browser can't read
 * other sites' redirects. This follows them, only on those sites, and returns the final
 * address so the ad can be played inline. No secrets, nothing stored.
 */

const START =
  /^https:\/\/(vm\.tiktok\.com|vt\.tiktok\.com|(www\.|m\.)?tiktok\.com\/t|fb\.watch|(www\.|m\.|web\.)?facebook\.com\/share)\//i;
const ALLOWED_HOST = /(^|\.)(tiktok\.com|facebook\.com|fb\.watch)$/i;
const MAX_HOPS = 5;

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Max-Age': '86400',
};

function reply(status: number, body: Record<string, string>, cache = 'no-store'): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': cache },
  });
}

/** Facebook sends visitors without a session to /login?next=<the real page>. */
function unwrapLogin(u: URL): URL {
  const next = /\/login/.test(u.pathname) ? u.searchParams.get('next') : null;
  if (!next) return u;
  try {
    return new URL(next);
  } catch {
    return u;
  }
}

export async function resolveLink(
  request: Request,
  fetcher: typeof fetch = fetch,
): Promise<Response> {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (request.method !== 'GET') return reply(405, { error: 'method not allowed' });

  const start = new URL(request.url).searchParams.get('url') ?? '';
  if (!START.test(start) || start.length > 500) return reply(400, { error: 'unsupported link' });

  let current = new URL(start);
  for (let hop = 0; hop < MAX_HOPS; hop++) {
    let res: Response;
    try {
      res = await fetcher(current.toString(), {
        method: 'GET',
        redirect: 'manual',
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36',
          Accept: 'text/html',
        },
      });
    } catch {
      return reply(502, { error: 'unreachable' });
    }
    const location = res.headers.get('Location');
    if (res.status < 300 || res.status > 399 || !location) break;
    let next: URL;
    try {
      next = unwrapLogin(new URL(location, current));
    } catch {
      break;
    }
    if (next.protocol !== 'https:' || !ALLOWED_HOST.test(next.hostname)) break;
    current = next;
  }
  current = unwrapLogin(current);
  return reply(200, { url: current.toString() }, 'public, max-age=86400');
}

export const onRequest = (context: { request: Request }): Promise<Response> =>
  resolveLink(context.request);

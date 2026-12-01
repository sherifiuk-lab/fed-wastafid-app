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

  const browser = await follow(start, BROWSER_UA, fetcher);
  if (!browser) return reply(502, { error: 'unreachable' });
  let found = browser.url;
  if (!isResolved(found)) {
    // Facebook keeps its share links behind a login page for unknown visitors, but tells its
    // own link-preview robot the real page (og:url), as it does for any site showing a preview.
    const preview = await follow(start, PREVIEW_UA, fetcher);
    const page = preview && (isResolved(preview.url) ? preview.url : await pageAddress(preview));
    if (page) found = page;
  }
  return reply(200, { url: found }, 'public, max-age=86400');
}

const BROWSER_UA =
  'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36';
const PREVIEW_UA = 'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)';

/** Still a share/login address (not the video's own page)? */
function isResolved(url: string): boolean {
  const u = new URL(url);
  if (/(^|\.)fb\.watch$/i.test(u.hostname)) return false;
  if (/^(vm|vt)\.tiktok\.com$/i.test(u.hostname)) return false;
  return !/^\/(share|t|login)(\/|$)/.test(u.pathname);
}

/** Follows redirects by hand, only on TikTok/Facebook. Null when the site can't be reached. */
async function follow(
  start: string,
  userAgent: string,
  fetcher: typeof fetch,
): Promise<{ url: string; res: Response } | null> {
  let current = new URL(start);
  let res: Response | null = null;
  for (let hop = 0; hop < MAX_HOPS; hop++) {
    try {
      res = await fetcher(current.toString(), {
        method: 'GET',
        redirect: 'manual',
        headers: { 'User-Agent': userAgent, Accept: 'text/html' },
      });
    } catch {
      return null;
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
  if (!res) return null;
  return { url: unwrapLogin(current).toString(), res };
}

/** The page's own address from its preview tags (og:url, else canonical). */
async function pageAddress(found: { res: Response } | null): Promise<string | null> {
  if (!found || found.res.status !== 200) return null;
  const html = (await found.res.text().catch(() => '')).slice(0, 500_000);
  const raw =
    /<meta[^>]+property=["']og:url["'][^>]+content=["']([^"']+)["']/i.exec(html)?.[1] ??
    /<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:url["']/i.exec(html)?.[1] ??
    /<link[^>]+rel=["']canonical["'][^>]+href=["']([^"']+)["']/i.exec(html)?.[1];
  if (!raw) return null;
  try {
    const u = new URL(raw.replace(/&amp;/g, '&'));
    return u.protocol === 'https:' && ALLOWED_HOST.test(u.hostname) && isResolved(u.toString())
      ? u.toString()
      : null;
  } catch {
    return null;
  }
}

interface EdgeCache {
  match(key: Request): Promise<Response | undefined>;
  put(key: Request, value: Response): Promise<void>;
}

/** Same link asked again (every member's phone): answered from Cloudflare's cache for a day. */
async function cached(request: Request): Promise<Response> {
  const cache = (globalThis as { caches?: { default?: EdgeCache } }).caches?.default;
  if (!cache || request.method !== 'GET') return resolveLink(request);
  const key = new Request(request.url, { method: 'GET' });
  const hit = await cache.match(key);
  if (hit) return hit;
  const res = await resolveLink(request);
  if (res.status === 200) await cache.put(key, res.clone()).catch(() => undefined);
  return res;
}

export const onRequest = (context: { request: Request }): Promise<Response> =>
  cached(context.request);

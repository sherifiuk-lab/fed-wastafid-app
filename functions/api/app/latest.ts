/**
 * GET /api/app/latest  (Cloudflare Pages Function)
 *
 * The newest Android app published for download from the site (a GitHub release made by
 * .github/workflows/android-release.yml, tag `app-<versionCode>`). The site uses it to offer
 * the download, and the downloaded app to say a newer version is out. Public data only.
 */

const RELEASES = 'https://api.github.com/repos/sherifiuk-lab/fed-wastafid-app/releases/latest';
export const DOWNLOAD_URL = 'https://rontab.com/app.apk';

const HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Content-Type': 'application/json; charset=utf-8',
};

interface Release {
  tag_name?: unknown;
  name?: unknown;
  body?: unknown;
  published_at?: unknown;
  assets?: { name?: unknown; size?: unknown }[];
}

export async function latestApp(fetcher: typeof fetch = fetch): Promise<Response> {
  let release: Release;
  try {
    const res = await fetcher(RELEASES, {
      headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'rontab-app-check' },
    });
    if (!res.ok) throw new Error(String(res.status));
    release = (await res.json()) as Release;
  } catch {
    return new Response(JSON.stringify({ available: false }), {
      status: 200,
      headers: { ...HEADERS, 'Cache-Control': 'public, max-age=60' },
    });
  }
  const code = /^app-(\d+)$/.exec(typeof release.tag_name === 'string' ? release.tag_name : '');
  const apk = release.assets?.find((a) => a.name === 'fed-wastafid.apk');
  if (!code?.[1] || !apk) {
    return new Response(JSON.stringify({ available: false }), {
      status: 200,
      headers: { ...HEADERS, 'Cache-Control': 'public, max-age=60' },
    });
  }
  const name = typeof release.name === 'string' ? release.name : '';
  return new Response(
    JSON.stringify({
      available: true,
      versionCode: Number(code[1]),
      versionName: /(\d+\.\d+\.\d+)/.exec(name)?.[1] ?? '',
      notes: typeof release.body === 'string' ? release.body.slice(0, 500) : '',
      bytes: typeof apk.size === 'number' ? apk.size : 0,
      url: DOWNLOAD_URL,
    }),
    { status: 200, headers: { ...HEADERS, 'Cache-Control': 'public, max-age=600' } },
  );
}

interface EdgeCache {
  match(key: Request): Promise<Response | undefined>;
  put(key: Request, value: Response): Promise<void>;
}

/** GitHub allows few anonymous calls: every phone is answered from Cloudflare's cache. */
export const onRequest = async (context: { request: Request }): Promise<Response> => {
  const cache = (globalThis as { caches?: { default?: EdgeCache } }).caches?.default;
  const key = new Request(new URL('/api/app/latest', context.request.url).toString());
  const hit = await cache?.match(key);
  if (hit) return hit;
  const res = await latestApp();
  await cache?.put(key, res.clone()).catch(() => undefined);
  return res;
};

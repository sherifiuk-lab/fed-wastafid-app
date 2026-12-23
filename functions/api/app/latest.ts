/**
 * GET /api/app/latest  (Cloudflare Pages Function)
 *
 * The newest Android app published for download from the site (a GitHub release made by
 * .github/workflows/android-release.yml, tag `app-<versionCode>`). The site uses it to offer
 * the download, and the downloaded app to say a newer version is out. Public data only.
 */

import { KNOWN_RELEASE } from './knownRelease';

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
  assets?: { name?: unknown; size?: unknown }[];
}

interface Latest {
  versionCode: number;
  versionName: string;
  notes: string;
  bytes: number;
}

const codeOf = (tag: string) => Number(/^app-(\d+)$/.exec(tag)?.[1] ?? 0);
const nameOf = (title: string) => /(\d+\.\d+\.\d+)/.exec(title)?.[1] ?? '';

/** GitHub's API: everything about the release, but few anonymous calls an hour per address. */
async function fromApi(fetcher: typeof fetch): Promise<Latest | null> {
  const res = await fetcher(RELEASES, {
    headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'rontab-app-check' },
  });
  if (!res.ok) return null;
  const release = (await res.json()) as Release;
  const versionCode = codeOf(typeof release.tag_name === 'string' ? release.tag_name : '');
  const apk = release.assets?.find((a) => a.name === 'fed-wastafid.apk');
  if (!versionCode || !apk) return null;
  return {
    versionCode,
    versionName: nameOf(typeof release.name === 'string' ? release.name : ''),
    notes: typeof release.body === 'string' ? release.body.slice(0, 500) : '',
    bytes: typeof apk.size === 'number' ? apk.size : 0,
  };
}

export async function latestApp(
  fetcher: typeof fetch = fetch,
  known: Latest = KNOWN_RELEASE,
): Promise<Response> {
  const found = await fromApi(fetcher).catch(() => null);
  const latest = found && found.versionCode >= known.versionCode ? found : known;
  return new Response(JSON.stringify({ available: true, ...latest, url: DOWNLOAD_URL }), {
    status: 200,
    // GitHub said nothing: ask it again soon.
    headers: { ...HEADERS, 'Cache-Control': `public, max-age=${found ? '600' : '60'}` },
  });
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

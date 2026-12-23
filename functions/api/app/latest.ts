/**
 * GET /api/app/latest  (Cloudflare Pages Function)
 *
 * The newest Android app published for download from the site (a GitHub release made by
 * .github/workflows/android-release.yml, tag `app-<versionCode>`). The site uses it to offer
 * the download, and the downloaded app to say a newer version is out. Public data only.
 */

const RELEASES = 'https://api.github.com/repos/sherifiuk-lab/fed-wastafid-app/releases/latest';
const RELEASE_PAGE = 'https://github.com/sherifiuk-lab/fed-wastafid-app/releases';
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
const AGENT = { 'User-Agent': 'rontab-app-check' };

/** GitHub's API: everything about the release, but few anonymous calls an hour per address. */
async function fromApi(fetcher: typeof fetch): Promise<Latest | null> {
  const res = await fetcher(RELEASES, {
    headers: { Accept: 'application/vnd.github+json', ...AGENT },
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

/**
 * The public release page, which has no such limit. Cloudflare's addresses are shared with many
 * sites, so the API refused us for days and nobody was told about a newer app (23 Dec 2026).
 */
async function fromPage(fetcher: typeof fetch): Promise<Latest | null> {
  const res = await fetcher(`${RELEASE_PAGE}/latest`, { headers: AGENT });
  const versionCode = codeOf(/\/releases\/tag\/([^/?#]+)/.exec(res.url)?.[1] ?? '');
  if (!res.ok || !versionCode) return null;
  const title = /<title>([^<]*)<\/title>/.exec(await res.text())?.[1] ?? '';
  // The size is only for the button's words: ask for one byte, the answer says how many there are.
  let bytes = 0;
  try {
    const apk = await fetcher(`${RELEASE_PAGE}/latest/download/fed-wastafid.apk`, {
      headers: { Range: 'bytes=0-0', ...AGENT },
    });
    if (apk.status === 404) return null;
    bytes = Number(/\/(\d+)$/.exec(apk.headers.get('Content-Range') ?? '')?.[1] ?? 0);
    await apk.body?.cancel();
  } catch {
    // The button goes without the size.
  }
  return { versionCode, versionName: nameOf(title), notes: '', bytes };
}

export async function latestApp(fetcher: typeof fetch = fetch): Promise<Response> {
  const latest =
    (await fromApi(fetcher).catch(() => null)) ?? (await fromPage(fetcher).catch(() => null));
  return new Response(
    JSON.stringify(
      latest ? { available: true, ...latest, url: DOWNLOAD_URL } : { available: false },
    ),
    {
      status: 200,
      headers: { ...HEADERS, 'Cache-Control': `public, max-age=${latest ? '600' : '60'}` },
    },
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

/**
 * GET /p/<post>?r=…&v=2  (Cloudflare Pages Function)
 *
 * The link a member shares for a post in «خواطر». Facebook, WhatsApp and the rest read the
 * page without running it and never see what comes after «#», so the old …#/khawater/<post>
 * link always showed the home page's logo. Here they get the post itself: its photo, the reel's
 * cover (and video), or a picture of the words, with the author's name and the first words.
 * People are sent straight on to the post in the app, with the same «r» so the share still
 * counts for whoever shared it. Public posts only (post_share_card); anything else looks like
 * the home page.
 */

interface Env {
  SUPABASE_URL?: string;
  SUPABASE_PUBLISHABLE_KEY?: string;
}

export interface ShareCard {
  id: string;
  name: string;
  body: string;
  image: string;
  image_w: number;
  image_h: number;
  video: string;
  reel: boolean;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SITE = 'فيد واستفيد';
const DEFAULT_TITLE = '🎁 فيد واستفيد — هدايا مجانية وخصومات يوميًا';
const DEFAULT_TEXT = 'خواطر وريلز وهدايا مجانية كل يوم. ادخل وشوف.';

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${String(c.charCodeAt(0))};`);

/** The words on one line, cut at a word near «max». */
export function snippet(body: string, max = 160): string {
  const line = body.replace(/\s+/g, ' ').trim();
  if (line.length <= max) return line;
  const cut = line.slice(0, max);
  const space = cut.lastIndexOf(' ');
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

const https = (u: string) => (/^https:\/\//i.test(u) ? u : '');

/** The post as the database shares it with strangers, or null (not public, gone, offline). */
export async function readCard(
  env: Env,
  id: string,
  fetcher: typeof fetch = fetch,
): Promise<ShareCard | null> {
  if (!UUID.test(id) || !env.SUPABASE_URL || !env.SUPABASE_PUBLISHABLE_KEY) return null;
  try {
    const res = await fetcher(`${env.SUPABASE_URL}/rest/v1/rpc/post_share_card`, {
      method: 'POST',
      headers: {
        apikey: env.SUPABASE_PUBLISHABLE_KEY,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ p_post: id }),
    });
    if (!res.ok) return null;
    const c = (await res.json()) as Partial<ShareCard> | null;
    if (!c || typeof c !== 'object' || c.id !== id) return null;
    return {
      id,
      name: typeof c.name === 'string' ? c.name : '',
      body: typeof c.body === 'string' ? c.body : '',
      image: https(typeof c.image === 'string' ? c.image : ''),
      image_w: Number(c.image_w) || 0,
      image_h: Number(c.image_h) || 0,
      video: https(typeof c.video === 'string' ? c.video : ''),
      reel: c.reel === true,
    };
  } catch {
    return null;
  }
}

/** The page: link-preview tags for the post, and a hop to it in the app for people. */
export function sharePage(url: URL, id: string, card: ShareCard | null): string {
  const app = `${url.origin}/${url.search}#/khawater/${UUID.test(id) ? id : ''}`;
  const link = `${url.origin}/p/${UUID.test(id) ? id : ''}`;
  const name = card?.name ?? '';
  const title = !card
    ? DEFAULT_TITLE
    : `${card.reel ? '🎬 ريل' : '💭 خاطرة'}${name ? ` من ${name}` : ''} على ${SITE}`;
  const text = card ? snippet(card.body) || DEFAULT_TEXT : DEFAULT_TEXT;
  const image = card?.image || `${url.origin}/og-image-v3.jpg`;
  const [w, h] = card?.image ? [card.image_w, card.image_h] : [1200, 630];
  const meta: [string, string][] = [
    ['og:site_name', SITE],
    ['og:type', card?.video ? 'video.other' : 'article'],
    ['og:url', link],
    ['og:title', title],
    ['og:description', text],
    ['og:image', image],
    ['og:image:secure_url', image],
    ['og:image:alt', title],
    ...(w > 0 && h > 0
      ? ([
          ['og:image:width', String(w)],
          ['og:image:height', String(h)],
        ] as [string, string][])
      : []),
    ...(card?.video
      ? ([
          ['og:video', card.video],
          ['og:video:secure_url', card.video],
          ['og:video:type', 'video/mp4'],
          ['og:video:width', '720'],
          ['og:video:height', '1280'],
        ] as [string, string][])
      : []),
    ['og:locale', 'ar_EG'],
  ];
  const tags = meta.map(([k, v]) => `<meta property="${k}" content="${esc(v)}">`).join('\n    ');
  return `<!doctype html>
<html lang="ar" dir="rtl">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>${esc(title)}</title>
    <meta name="description" content="${esc(text)}">
    <link rel="canonical" href="${esc(link)}">
    ${tags}
    <meta name="twitter:card" content="summary_large_image">
    <meta name="twitter:title" content="${esc(title)}">
    <meta name="twitter:description" content="${esc(text)}">
    <meta name="twitter:image" content="${esc(image)}">
    <meta name="theme-color" content="#008069">
    <script>location.replace(${JSON.stringify(app).replace(/</g, '\\u003c')});</script>
  </head>
  <body style="font-family:system-ui,sans-serif;text-align:center;padding:48px 16px;color:#0f0f0f">
    <p>بنفتح الخاطرة…</p>
    <p><a href="${esc(app)}" style="color:#008069;font-weight:700">افتحها في ${SITE}</a></p>
  </body>
</html>
`;
}

export async function sharedPost(
  request: Request,
  env: Env,
  id: string,
  fetcher: typeof fetch = fetch,
): Promise<Response> {
  const url = new URL(request.url);
  const card = await readCard(env, id, fetcher);
  return new Response(request.method === 'HEAD' ? null : sharePage(url, id, card), {
    status: 200,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      // A few minutes: an edited post or a new picture shows soon, a busy post costs little.
      'Cache-Control': 'public, max-age=300',
    },
  });
}

export const onRequest = (context: {
  request: Request;
  env: Env;
  params: { id?: string | string[] };
}): Promise<Response> => {
  const raw = context.params.id;
  const id = (Array.isArray(raw) ? raw[0] : raw) ?? '';
  return sharedPost(context.request, context.env, id);
};

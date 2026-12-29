/**
 * GET /l/<broadcast>?r=…&v=2  (Cloudflare Pages Function)
 *
 * The link shared for a «بث مباشر», like /p/<post>: WhatsApp and Facebook read who is live and
 * the title (live_share_card), people go straight on to the broadcast in the app with the same
 * «r», so a sign-up still counts for whoever shared it.
 */

interface Env {
  SUPABASE_URL?: string;
  SUPABASE_PUBLISHABLE_KEY?: string;
}

interface Card {
  name: string;
  title: string;
  image: string;
  live: boolean;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SITE = 'فيد واستفيد';
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${String(c.charCodeAt(0))};`);

async function readCard(env: Env, id: string, fetcher: typeof fetch): Promise<Card | null> {
  if (!UUID.test(id) || !env.SUPABASE_URL || !env.SUPABASE_PUBLISHABLE_KEY) return null;
  try {
    const res = await fetcher(`${env.SUPABASE_URL}/rest/v1/rpc/live_share_card`, {
      method: 'POST',
      headers: { apikey: env.SUPABASE_PUBLISHABLE_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_stream: id }),
    });
    if (!res.ok) return null;
    const c = (await res.json()) as Record<string, unknown> | null;
    if (!c || c.id !== id) return null;
    const text = (v: unknown) => (typeof v === 'string' ? v : '');
    const image = text(c.image);
    return {
      name: text(c.name),
      title: text(c.title),
      image: /^https:\/\//i.test(image) ? image : '',
      live: c.live === true,
    };
  } catch {
    return null;
  }
}

export async function sharedLive(
  request: Request,
  env: Env,
  id: string,
  fetcher: typeof fetch = fetch,
): Promise<Response> {
  const url = new URL(request.url);
  const known = UUID.test(id);
  const card = await readCard(env, id, fetcher);
  const app = `${url.origin}/${url.search}#${known ? `/live/${id}` : '/khawater'}`;
  const title = !card
    ? `🔴 البث المباشر على ${SITE}`
    : card.live
      ? `🔴 ${card.name} على الهوا دلوقتي على ${SITE}`
      : `بث ${card.name} على ${SITE} خلص`;
  const text = card?.title || 'ادخل اتفرج واكتب تعليقك.';
  const image = card?.image || `${url.origin}/og-image-v3.jpg`;
  const meta: [string, string][] = [
    ['og:site_name', SITE],
    ['og:type', 'website'],
    ['og:url', `${url.origin}/l/${known ? id : ''}`],
    ['og:title', title],
    ['og:description', text],
    ['og:image', image],
    ['og:image:alt', title],
    ['og:locale', 'ar_EG'],
  ];
  const tags = meta.map(([k, v]) => `<meta property="${k}" content="${esc(v)}">`).join('\n    ');
  const html = `<!doctype html>
<html lang="ar" dir="rtl">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>${esc(title)}</title>
    <meta name="description" content="${esc(text)}">
    ${tags}
    <meta name="twitter:card" content="summary">
    <meta name="theme-color" content="#008069">
    <script>location.replace(${JSON.stringify(app).replace(/</g, '\\u003c')});</script>
  </head>
  <body style="font-family:system-ui,sans-serif;text-align:center;padding:48px 16px;color:#0f0f0f">
    <p>بنفتح البث…</p>
    <p><a href="${esc(app)}" style="color:#008069;font-weight:700">افتحه في ${SITE}</a></p>
  </body>
</html>
`;
  return new Response(request.method === 'HEAD' ? null : html, {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      // Short: «live now» must not outlive the broadcast.
      'Cache-Control': 'public, max-age=60',
    },
  });
}

export const onRequest = (context: {
  request: Request;
  env: Env;
  params: { id?: string | string[] };
}): Promise<Response> => {
  const raw = context.params.id;
  return sharedLive(context.request, context.env, (Array.isArray(raw) ? raw[0] : raw) ?? '');
};

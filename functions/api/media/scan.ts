/**
 * POST /api/media/scan  {ticket, cursor?}  (Cloudflare Pages Function)
 *
 * Reads the list of files in the R2 bucket (path, size, date) and hands it to the database, page
 * by page. It only reads. The permission is a one-time ticket from _media_scan_start(); a wrong
 * one stops before the bucket is touched. Answers {files, cursor}: with a cursor, call again.
 */

interface Listed {
  objects: { key: string; size: number; uploaded: Date }[];
  truncated: boolean;
  cursor?: string;
}

export interface Env {
  MEDIA: { list(options: { limit: number; cursor?: string }): Promise<Listed> };
  SUPABASE_URL: string;
  SUPABASE_PUBLISHABLE_KEY: string;
}

const UUID_RE = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
/** Each page is two calls out, and one request may make fifty. */
const PAGES = 20;

const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });

export async function handleScan(request: Request, env: Env): Promise<Response> {
  if (request.method !== 'POST') return reply(405, { error: 'method not allowed' });
  const input = (await request.json().catch(() => null)) as {
    ticket?: unknown;
    cursor?: unknown;
  } | null;
  const ticket = input?.ticket;
  if (typeof ticket !== 'string' || !UUID_RE.test(ticket)) return reply(400, { error: 'ticket' });

  const save = async (files: unknown[], done: boolean) => {
    const res = await fetch(`${env.SUPABASE_URL.replace(/\/$/, '')}/rest/v1/rpc/media_scan_page`, {
      method: 'POST',
      headers: { apikey: env.SUPABASE_PUBLISHABLE_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_ticket: ticket, p_files: files, p_done: done }),
    });
    return res.ok;
  };

  if (!(await save([], false))) return reply(403, { error: 'not allowed' });
  let cursor = typeof input?.cursor === 'string' ? input.cursor : undefined;
  let files = 0;
  for (let page = 0; page < PAGES; page++) {
    const listed = await env.MEDIA.list({ limit: 1000, ...(cursor ? { cursor } : {}) });
    cursor = listed.truncated ? listed.cursor : undefined;
    files += listed.objects.length;
    const saved = await save(
      listed.objects.map((o) => ({ path: o.key, bytes: o.size, at: o.uploaded })),
      !cursor,
    );
    if (!saved) return reply(502, { error: 'not saved', files });
    if (!cursor) break;
  }
  return reply(200, { files, cursor: cursor ?? null });
}

export const onRequest = (context: { request: Request; env: Env }): Promise<Response> =>
  handleScan(context.request, context.env);

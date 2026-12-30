/**
 * POST /api/media/clean  {ticket}  (Cloudflare Pages Function)
 *
 * Deletes from the R2 bucket the files the database says nothing shows any more. The caller
 * chooses nothing: the ticket from _media_sweep_start() only opens the database's own list
 * (media_sweep_step), which is empty and closed while settings.media_cleanup_on is 0.
 */

export interface Env {
  MEDIA: { delete(keys: string[]): Promise<void> };
  SUPABASE_URL: string;
  SUPABASE_PUBLISHABLE_KEY: string;
}

const UUID_RE = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const PATH_RE = /^(members|admin)\/[0-9a-f-]{36}\.[a-z0-9]{2,4}$/;
/** 500 files each, two calls out: one request may make fifty. The rest waits for tomorrow. */
const ROUNDS = 20;

const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });

export async function handleClean(request: Request, env: Env): Promise<Response> {
  if (request.method !== 'POST') return reply(405, { error: 'method not allowed' });
  const input = (await request.json().catch(() => null)) as { ticket?: unknown } | null;
  const ticket = input?.ticket;
  if (typeof ticket !== 'string' || !UUID_RE.test(ticket)) return reply(400, { error: 'ticket' });

  /** Tells the database what is gone and gets the next files; null = refused. */
  const step = async (done: string[]): Promise<string[] | null> => {
    const res = await fetch(`${env.SUPABASE_URL.replace(/\/$/, '')}/rest/v1/rpc/media_sweep_step`, {
      method: 'POST',
      headers: { apikey: env.SUPABASE_PUBLISHABLE_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_ticket: ticket, p_done: done }),
    });
    if (!res.ok) return null;
    const next: unknown = await res.json();
    return Array.isArray(next)
      ? next.filter((p): p is string => typeof p === 'string' && PATH_RE.test(p))
      : null;
  };

  let files = 0;
  let next = await step([]);
  if (!next) return reply(403, { error: 'not allowed' });
  for (let round = 0; round < ROUNDS && next.length > 0; round++) {
    await env.MEDIA.delete(next);
    files += next.length;
    next = await step(next);
    if (!next) return reply(502, { error: 'stopped', files });
  }
  return reply(200, { files, left: next.length });
}

export const onRequest = (context: { request: Request; env: Env }): Promise<Response> =>
  handleClean(context.request, context.env);

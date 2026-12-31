/**
 * POST /api/live/{publish|watch|speak|hear|answer|look|close}, GET /api/live/status  (Cloudflare Pages Function)
 *
 * «البث المباشر» through Cloudflare Realtime (SFU). The browser never sees the app's secret:
 * it sends a one-time ticket from the database, and this function talks to the SFU.
 *
 *   publish  {ticket, sdp, tracks: [{mid, kind}]}  the host's camera and microphone -> {sdp}
 *   watch    {ticket}                              the host's video for a viewer    -> {sdp, session}
 *   speak    {ticket, sdp, tracks}                  a viewer's microphone           -> {sdp}
 *   hear     {ticket}                              that viewer's voice for others  -> {sdp, session}
 *   answer   {session, sdp}                        the viewer's answer to that offer
 *   look     {ticket, image}                       a still of the host's picture, as base64 JPEG:
 *                                                  two bad ones in a row stop it -> {result}
 *   close    {ticket}                              the admin cuts a broadcast
 *   status                                         which of the two secrets is not set (names only)
 *
 * LIVE_APP_ID and LIVE_APP_SECRET are encrypted secrets in the Pages project's settings (made
 * under Realtime > Serverless SFU). Never put them in wrangler.toml.
 */

import { lookAt, type AiBinding } from '../../shared/guard';

export interface Env {
  AI?: AiBinding;
  SUPABASE_URL: string;
  SUPABASE_PUBLISHABLE_KEY: string;
  LIVE_APP_ID?: string;
  LIVE_APP_SECRET?: string;
}

const SFU = 'https://rtc.live.cloudflare.com/v1/apps';
const UUID_RE = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const SESSION_RE = /^[A-Za-z0-9_-]{8,128}$/;
const MID_RE = /^[A-Za-z0-9_-]{1,16}$/;
const MAX_SDP = 60_000;
/** A still is about 60 KB; as base64 a third more. */
const MAX_STILL = 400_000;
const FAILED = 'البث مش راضي يوصل، جرّب تاني';

const CORS = {
  // The ticket is the permission, so the site and the Android/iOS app may call.
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Max-Age': '86400',
};

function reply(status: number, body: Record<string, unknown>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...CORS,
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

/** An error whose text the member may read. */
class Refused extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function rpc(env: Env, fn: string, args: Record<string, unknown>): Promise<unknown> {
  const res = await fetch(`${env.SUPABASE_URL.replace(/\/$/, '')}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: { apikey: env.SUPABASE_PUBLISHABLE_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify(args),
  });
  const body = (await res.json().catch(() => null)) as unknown;
  if (res.ok) return body;
  const message = (body as { message?: unknown } | null)?.message;
  throw new Refused(403, typeof message === 'string' && message ? message : FAILED);
}

interface SfuAnswer {
  sessionId?: unknown;
  errorCode?: unknown;
  sessionDescription?: { type?: unknown; sdp?: unknown };
  tracks?: { errorCode?: unknown }[];
}

/** One call to the SFU. A 200 can still carry an error, for the whole call or for one track. */
async function sfu(env: Env, method: string, path: string, body?: unknown): Promise<SfuAnswer> {
  const res = await fetch(`${SFU}/${env.LIVE_APP_ID ?? ''}/sessions/${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${env.LIVE_APP_SECRET ?? ''}`,
      'Content-Type': 'application/json',
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const out = (await res.json().catch(() => ({}))) as SfuAnswer;
  const bad = out.errorCode ?? out.tracks?.find((t) => t.errorCode)?.errorCode;
  if (!res.ok || bad) {
    console.error('SFU', method, path.split('/').slice(1).join('/'), res.status, bad);
    throw new Refused(502, FAILED);
  }
  return out;
}

async function newSession(env: Env): Promise<string> {
  const { sessionId } = await sfu(env, 'POST', 'new');
  if (typeof sessionId !== 'string' || !SESSION_RE.test(sessionId)) throw new Refused(502, FAILED);
  return sessionId;
}

function sdpOf(out: SfuAnswer): string {
  const sdp = out.sessionDescription?.sdp;
  if (typeof sdp !== 'string') throw new Refused(502, FAILED);
  return sdp;
}

/** The viewer gets its session signed, so nobody can answer for a session that is not theirs. */
export async function sign(env: Env, session: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(env.LIVE_APP_SECRET ?? ''),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const mac = new Uint8Array(
    await crypto.subtle.sign('HMAC', key, enc.encode(`viewer:${session}`)),
  );
  return `${session}.${[...mac].map((b) => b.toString(16).padStart(2, '0')).join('')}`;
}

async function claim(env: Env, ticket: unknown, kind: string) {
  if (typeof ticket !== 'string' || !UUID_RE.test(ticket)) throw new Refused(400, FAILED);
  const t = (await rpc(env, 'claim_live_ticket', { p_ticket: ticket })) as {
    kind?: unknown;
    session?: unknown;
    mids?: unknown;
  } | null;
  if (t?.kind !== kind) throw new Refused(403, FAILED);
  return {
    ticket,
    session: typeof t.session === 'string' ? t.session : '',
    mids: Array.isArray(t.mids) ? t.mids.filter((m): m is string => typeof m === 'string') : [],
  };
}

function goodSdp(sdp: unknown): string {
  if (typeof sdp !== 'string' || !sdp.startsWith('v=0') || sdp.length > MAX_SDP)
    throw new Refused(400, FAILED);
  return sdp;
}

/** The track names are fixed by kind; mids are kept in this order: audio, then video. */
const KINDS = ['audio', 'video'] as const;

type Kind = (typeof KINDS)[number];

function midsByKind(tracks: unknown, kinds: readonly Kind[] = KINDS): string[] {
  const list = Array.isArray(tracks) ? (tracks as { mid?: unknown; kind?: unknown }[]) : [];
  return kinds.map((k) => {
    const mid = list.find((x) => x.kind === k)?.mid;
    if (typeof mid !== 'string' || !MID_RE.test(mid)) throw new Refused(400, FAILED);
    return mid;
  });
}

/** Somebody's sound (and picture) for one listener, in a connection of its own. */
async function pull(env: Env, from: string, kinds: readonly Kind[]) {
  const session = await newSession(env);
  const out = await sfu(env, 'POST', `${session}/tracks/new`, {
    tracks: kinds.map((trackName) => ({ location: 'remote', sessionId: from, trackName })),
  });
  return { sdp: sdpOf(out), session: await sign(env, session) };
}

/** Takes the host's picture and sound off the air, whatever their phone does. */
async function cut(env: Env, host: { session: string; mids: string[] }): Promise<void> {
  if (!host.session) return;
  await sfu(env, 'PUT', `${host.session}/tracks/close`, {
    tracks: host.mids.map((mid) => ({ mid })),
    force: true,
  });
}

type Body = Record<string, unknown>;

const ACTIONS: Record<string, (env: Env, body: Body) => Promise<Record<string, unknown>>> = {
  async publish(env, body) {
    const sdp = goodSdp(body.sdp);
    const mids = midsByKind(body.tracks);
    const { ticket } = await claim(env, body.ticket, 'host');
    const session = await newSession(env);
    const out = await sfu(env, 'POST', `${session}/tracks/new`, {
      sessionDescription: { type: 'offer', sdp },
      tracks: KINDS.map((trackName, i) => ({ location: 'local', mid: mids[i], trackName })),
    });
    await rpc(env, 'live_published', { p_ticket: ticket, p_session: session, p_mids: mids });
    return { sdp: sdpOf(out) };
  },

  async watch(env, body) {
    const host = await claim(env, body.ticket, 'watch');
    return pull(env, host.session, KINDS);
  },

  async speak(env, body) {
    const sdp = goodSdp(body.sdp);
    const [mid] = midsByKind(body.tracks, ['audio']);
    const { ticket } = await claim(env, body.ticket, 'speak');
    const session = await newSession(env);
    const out = await sfu(env, 'POST', `${session}/tracks/new`, {
      sessionDescription: { type: 'offer', sdp },
      tracks: [{ location: 'local', mid, trackName: 'audio' }],
    });
    await rpc(env, 'live_spoke', { p_ticket: ticket, p_session: session });
    return { sdp: sdpOf(out) };
  },

  async hear(env, body) {
    const speaker = await claim(env, body.ticket, 'hear');
    return pull(env, speaker.session, ['audio']);
  },

  async answer(env, body) {
    const signed = typeof body.session === 'string' ? body.session : '';
    const session = signed.split('.')[0] ?? '';
    if (!SESSION_RE.test(session) || (await sign(env, session)) !== signed)
      throw new Refused(403, FAILED);
    await sfu(env, 'PUT', `${session}/renegotiate`, {
      sessionDescription: { type: 'answer', sdp: goodSdp(body.sdp) },
    });
    return { ok: true };
  },

  async close(env, body) {
    const host = await claim(env, body.ticket, 'close');
    await cut(env, host);
    return { ok: true };
  },

  async look(env, body) {
    const image = typeof body.image === 'string' ? body.image : '';
    if (!image || image.length > MAX_STILL || !/^[A-Za-z0-9+/]+=*$/.test(image))
      throw new Refused(400, FAILED);
    const host = await claim(env, body.ticket, 'look');
    const still = Uint8Array.from(atob(image), (c) => c.charCodeAt(0));
    const verdict = await lookAt(env.AI, still, 'image/jpeg');
    if (!verdict) return { result: 'ok' };
    const result = await rpc(env, 'live_looked', { p_ticket: host.ticket, p_bad: verdict.bad });
    if (result === 'stop') await cut(env, host);
    return { result };
  },
};

export async function handleLive(request: Request, env: Env, action: string): Promise<Response> {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  // A pasted value often brings a space or a line break with it.
  env = {
    ...env,
    LIVE_APP_ID: env.LIVE_APP_ID?.trim() ?? '',
    LIVE_APP_SECRET: env.LIVE_APP_SECRET?.trim() ?? '',
  };
  const missing = (['LIVE_APP_ID', 'LIVE_APP_SECRET'] as const).filter((k) => !env[k]);
  const ready = missing.length === 0;
  if (action === 'status') return reply(200, { ready, missing });
  const run = Object.hasOwn(ACTIONS, action) ? ACTIONS[action] : undefined;
  if (!run) return reply(404, { error: 'not found' });
  if (request.method !== 'POST') return reply(405, { error: 'method not allowed' });
  if (!ready) return reply(503, { error: 'البث المباشر لسه مش متوصل' });
  const body = (await request.json().catch(() => null)) as Body | null;
  if (!body || typeof body !== 'object') return reply(400, { error: FAILED });
  try {
    return reply(200, await run(env, body));
  } catch (e) {
    if (e instanceof Refused) return reply(e.status, { error: e.message });
    console.error('live', action, e);
    return reply(502, { error: FAILED });
  }
}

export const onRequest = (context: {
  request: Request;
  env: Env;
  params: { action: string };
}): Promise<Response> => handleLive(context.request, context.env, context.params.action);

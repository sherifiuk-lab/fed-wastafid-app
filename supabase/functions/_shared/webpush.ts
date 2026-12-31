// Web Push for browsers and iPhone home-screen apps: the message is encrypted for one browser
// (RFC 8291, aes128gcm) and signed with the site's key (RFC 8292, VAPID). WebCrypto and fetch
// only, so it runs in the Edge Function (Deno) and in unit tests (Node).
import { base64Url, type PendingNotification } from './fcm.ts';

export interface WebSubscription {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

const encoder = new TextEncoder();
const CURVE = { name: 'ECDH', namedCurve: 'P-256' } as const;

export function fromBase64Url(s: string): Uint8Array<ArrayBuffer> {
  const raw = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) out[i] = raw.charCodeAt(i);
  return out;
}

function join(...parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

// The browsers' own push services. A member could save any address as «their browser»: nothing
// else is ever called from the server.
const SERVICES =
  /^(fcm\.googleapis\.com|web\.push\.apple\.com|updates\.push\.services\.mozilla\.com|[a-z0-9-]+\.notify\.windows\.com)$/;

/** A saved browser (JSON in push_tokens.token), or null for an app's FCM token. */
export function parseSubscription(token: string): WebSubscription | null | 'bad' {
  if (!token.startsWith('{')) return null;
  try {
    const s = JSON.parse(token) as Partial<WebSubscription>;
    const url = new URL(s.endpoint ?? '');
    if (url.protocol !== 'https:' || url.port || !SERVICES.test(url.hostname)) return 'bad';
    if (fromBase64Url(s.keys?.p256dh ?? '').length !== 65) return 'bad';
    if (fromBase64Url(s.keys?.auth ?? '').length !== 16) return 'bad';
    return s as WebSubscription;
  } catch {
    return 'bad';
  }
}

export interface VapidKey {
  publicKey: string;
  sign: CryptoKey;
}

/** WEB_PUSH_KEY: «public.private», as the admin page makes it. */
export async function readVapidKey(secret: string): Promise<VapidKey> {
  const [publicKey = '', d = ''] = secret.trim().split('.');
  const point = fromBase64Url(publicKey);
  if (point.length !== 65) throw new Error('WEB_PUSH_KEY is not valid');
  const sign = await crypto.subtle.importKey(
    'jwk',
    {
      kty: 'EC',
      crv: 'P-256',
      x: base64Url(point.slice(1, 33)),
      y: base64Url(point.slice(33)),
      d,
    },
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign'],
  );
  return { publicKey, sign };
}

export async function vapidHeader(
  key: VapidKey,
  endpoint: string,
  nowSeconds = Math.floor(Date.now() / 1000),
): Promise<string> {
  const head = base64Url(JSON.stringify({ typ: 'JWT', alg: 'ES256' }));
  const claims = base64Url(
    JSON.stringify({
      aud: new URL(endpoint).origin,
      exp: nowSeconds + 12 * 3600,
      sub: 'https://rontab.com',
    }),
  );
  const signature = await crypto.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' },
    key.sign,
    encoder.encode(`${head}.${claims}`),
  );
  return `vapid t=${head}.${claims}.${base64Url(signature)}, k=${key.publicKey}`;
}

async function hkdf(
  secret: ArrayBuffer | Uint8Array<ArrayBuffer>,
  salt: Uint8Array<ArrayBuffer>,
  info: Uint8Array<ArrayBuffer>,
  length: number,
) {
  const key = await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(
    await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, length * 8),
  );
}

/** The body of the request: only that one browser can read it. */
export async function encrypt(
  sub: WebSubscription,
  message: string,
): Promise<Uint8Array<ArrayBuffer>> {
  const theirs = fromBase64Url(sub.keys.p256dh);
  const pair = await crypto.subtle.generateKey(CURVE, true, ['deriveBits']);
  const mine = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
  const shared = await crypto.subtle.deriveBits(
    { name: 'ECDH', public: await crypto.subtle.importKey('raw', theirs, CURVE, false, []) },
    pair.privateKey,
    256,
  );
  const secret = await hkdf(
    shared,
    fromBase64Url(sub.keys.auth),
    join(encoder.encode('WebPush: info\0'), theirs, mine),
    32,
  );
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const aes = await hkdf(secret, salt, encoder.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(secret, salt, encoder.encode('Content-Encoding: nonce\0'), 12);
  const sealed = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: nonce },
    await crypto.subtle.importKey('raw', aes, 'AES-GCM', false, ['encrypt']),
    join(encoder.encode(message), new Uint8Array([2])),
  );
  // salt, record size 4096, then our public key.
  return join(salt, new Uint8Array([0, 0, 16, 0, mine.length]), mine, new Uint8Array(sealed));
}

/** What public/push-sw.js shows. */
export function webMessage(n: PendingNotification, unread = 0): string {
  const route = typeof n.data?.route === 'string' ? n.data.route : '/notifications';
  return JSON.stringify({
    id: n.id,
    title: n.title,
    body: n.body.slice(0, 300),
    route,
    unread: Math.max(0, Math.floor(unread)),
  });
}

export async function sendWebPush(
  key: VapidKey,
  sub: WebSubscription,
  message: string,
  fetchFn: typeof fetch = fetch,
): Promise<{ ok: boolean; dead: boolean; status: number }> {
  const res = await fetchFn(sub.endpoint, {
    method: 'POST',
    headers: {
      Authorization: await vapidHeader(key, sub.endpoint),
      'Content-Encoding': 'aes128gcm',
      'Content-Type': 'application/octet-stream',
      TTL: '86400',
      Urgency: 'high',
    },
    body: await encrypt(sub, message),
    redirect: 'error',
  });
  await res.body?.cancel();
  // Gone: the member turned it off, or removed the app from the home screen.
  return { ok: res.ok, dead: res.status === 404 || res.status === 410, status: res.status };
}

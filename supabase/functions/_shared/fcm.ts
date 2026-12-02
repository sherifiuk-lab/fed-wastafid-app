// FCM HTTP v1 helpers. Runtime-agnostic (WebCrypto + fetch) so they run in the Edge
// Function (Deno) and in unit tests (Node).

export interface ServiceAccount {
  project_id: string;
  client_email: string;
  private_key: string;
}

export interface PendingNotification {
  id: string;
  kind: string;
  title: string;
  body: string;
  data: Record<string, unknown> | null;
}

const encoder = new TextEncoder();

export function base64Url(input: ArrayBuffer | Uint8Array | string): string {
  const bytes = typeof input === 'string' ? encoder.encode(input) : new Uint8Array(input);
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function pemToDer(pem: string): ArrayBuffer {
  const body = pem.replace(/-----(BEGIN|END) PRIVATE KEY-----/g, '').replace(/\s+/g, '');
  const raw = atob(body);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) out[i] = raw.charCodeAt(i);
  return out.buffer;
}

const SCOPE = 'https://www.googleapis.com/auth/firebase.messaging';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';

/** Signed RS256 JWT asserting the service account, valid for one hour. */
export async function serviceAccountJwt(
  sa: ServiceAccount,
  nowSeconds = Math.floor(Date.now() / 1000),
): Promise<string> {
  const header = base64Url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claims = base64Url(
    JSON.stringify({
      iss: sa.client_email,
      scope: SCOPE,
      aud: TOKEN_URL,
      iat: nowSeconds,
      exp: nowSeconds + 3600,
    }),
  );
  const key = await crypto.subtle.importKey(
    'pkcs8',
    pemToDer(sa.private_key),
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const signature = await crypto.subtle.sign(
    'RSASSA-PKCS1-v1_5',
    key,
    encoder.encode(`${header}.${claims}`),
  );
  return `${header}.${claims}.${base64Url(signature)}`;
}

/** Exchanges the service-account JWT for a short-lived OAuth access token. */
export async function accessToken(
  sa: ServiceAccount,
  fetchFn: typeof fetch = fetch,
): Promise<string> {
  const res = await fetchFn(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: await serviceAccountJwt(sa),
    }),
  });
  if (!res.ok) throw new Error(`oauth ${String(res.status)}`);
  const json = (await res.json()) as { access_token?: string };
  if (!json.access_token) throw new Error('oauth: no token');
  return json.access_token;
}

/**
 * One FCM v1 message. Data values must be strings; `route` opens the right screen on tap.
 * `unread` (the member's unread notifications) becomes the number on the app icon.
 */
export function buildMessage(token: string, n: PendingNotification, unread = 0) {
  const count = Math.max(0, Math.floor(unread));
  const route = typeof n.data?.route === 'string' ? n.data.route : '/notifications';
  return {
    message: {
      token,
      notification: { title: n.title, body: n.body },
      data: { id: n.id, kind: n.kind, route },
      android: {
        priority: 'high',
        notification: {
          channel_id: 'fw-default',
          sound: 'default',
          ...(count ? { notification_count: count } : {}),
        },
      },
      apns: { payload: { aps: { sound: 'default', ...(count ? { badge: count } : {}) } } },
    },
  };
}

/** FCM says this device token will never work again: remove it. */
export function isDeadToken(status: number, body: string): boolean {
  if (status === 404) return true;
  return (
    /UNREGISTERED|registration-token-not-registered/.test(body) ||
    (status === 400 && /INVALID_ARGUMENT/.test(body) && /token/i.test(body))
  );
}

export function sendUrl(projectId: string): string {
  return `https://fcm.googleapis.com/v1/projects/${projectId}/messages:send`;
}

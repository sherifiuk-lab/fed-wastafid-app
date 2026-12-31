import { expect, test } from 'vitest';
import { base64Url } from './fcm';
import {
  encrypt,
  fromBase64Url,
  parseSubscription,
  readVapidKey,
  sendWebPush,
  vapidHeader,
  webMessage,
} from './webpush';

const enc = new TextEncoder();
const sub = async () => {
  const pair = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, [
    'deriveBits',
  ]);
  const pub = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
  const auth = crypto.getRandomValues(new Uint8Array(16));
  return {
    pair,
    pub,
    auth,
    s: {
      endpoint: 'https://fcm.googleapis.com/fcm/send/abc',
      keys: { p256dh: base64Url(pub), auth: base64Url(auth) },
    },
  };
};
const vapid = async () => {
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
    'sign',
    'verify',
  ]);
  const pub = base64Url(await crypto.subtle.exportKey('raw', pair.publicKey));
  const jwk = await crypto.subtle.exportKey('jwk', pair.privateKey);
  return { pair, pub, secret: `${pub}.${jwk.d ?? ''}` };
};
const derive = async (
  k: ArrayBuffer | Uint8Array<ArrayBuffer>,
  salt: Uint8Array<ArrayBuffer>,
  info: Uint8Array<ArrayBuffer>,
  n: number,
) =>
  crypto.subtle.deriveBits(
    { name: 'HKDF', hash: 'SHA-256', salt, info },
    await crypto.subtle.importKey('raw', k, 'HKDF', false, ['deriveBits']),
    n * 8,
  );

test('the browser it was sealed for can read it (as the browser does it)', async () => {
  const { pair, pub, auth, s } = await sub();
  const body = await encrypt(s, 'سمر ردت عليك');
  const salt = body.slice(0, 16);
  expect([...body.slice(16, 21)]).toEqual([0, 0, 16, 0, 65]);
  const server = body.slice(21, 86);
  const shared = await crypto.subtle.deriveBits(
    {
      name: 'ECDH',
      public: await crypto.subtle.importKey(
        'raw',
        server,
        { name: 'ECDH', namedCurve: 'P-256' },
        false,
        [],
      ),
    },
    pair.privateKey,
    256,
  );
  const info = new Uint8Array([...enc.encode('WebPush: info\0'), ...pub, ...server]);
  const ikm = await derive(shared, auth, info, 32);
  const key = await derive(ikm, salt, enc.encode('Content-Encoding: aes128gcm\0'), 16);
  const iv = await derive(ikm, salt, enc.encode('Content-Encoding: nonce\0'), 12);
  const plain = new Uint8Array(
    await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv },
      await crypto.subtle.importKey('raw', key, 'AES-GCM', false, ['decrypt']),
      body.slice(86),
    ),
  );
  expect(plain.at(-1)).toBe(2);
  expect(new TextDecoder().decode(plain.slice(0, -1))).toBe('سمر ردت عليك');
});

test('signed with the site’s key, for that push service only', async () => {
  const { pair, pub, secret } = await vapid();
  const header = await vapidHeader(
    await readVapidKey(secret),
    'https://web.push.apple.com/x',
    1000,
  );
  const [, jwt = '', k] = /^vapid t=([^,]+), k=(.+)$/.exec(header) ?? [];
  expect(k).toBe(pub);
  const [h = '', c = '', sig = ''] = jwt.split('.');
  expect(JSON.parse(new TextDecoder().decode(fromBase64Url(c)))).toMatchObject({
    aud: 'https://web.push.apple.com',
    exp: 1000 + 43200,
  });
  expect(
    await crypto.subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      pair.publicKey,
      fromBase64Url(sig),
      enc.encode(`${h}.${c}`),
    ),
  ).toBe(true);
  await expect(readVapidKey('nonsense')).rejects.toThrow();
});

test('only the browsers’ own push services are ever called', async () => {
  const { s } = await sub();
  const at = (endpoint: string) => parseSubscription(JSON.stringify({ ...s, endpoint }));
  expect(at('https://web.push.apple.com/abc')).toMatchObject({ keys: s.keys });
  expect(at('https://wns2-par02p.notify.windows.com/w/?token=x')).not.toBe('bad');
  for (const bad of [
    'http://fcm.googleapis.com/x',
    'https://fcm.googleapis.com.evil.test/x',
    'https://fcm.googleapis.com:8443/x',
    'https://169.254.169.254/latest',
    'https://localhost/x',
  ])
    expect(at(bad)).toBe('bad');
  expect(parseSubscription('{"endpoint":')).toBe('bad');
  expect(parseSubscription('fcm-token-of-the-android-app')).toBeNull();
});

test('a browser that is gone is reported, to be removed', async () => {
  const { s } = await sub();
  const key = await readVapidKey((await vapid()).secret);
  const answer = (status: number) =>
    sendWebPush(key, s, 'x', () => Promise.resolve(new Response(null, { status })));
  expect(await answer(201)).toMatchObject({ ok: true, dead: false });
  expect(await answer(410)).toMatchObject({ ok: false, dead: true });
  expect(await answer(429)).toMatchObject({ ok: false, dead: false });
  expect(
    JSON.parse(webMessage({ id: '1', kind: 'system', title: 'ت', body: 'ب', data: null }, 3)),
  ).toEqual({ id: '1', title: 'ت', body: 'ب', route: '/notifications', unread: 3 });
});

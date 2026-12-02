import { describe, expect, it } from 'vitest';
import { base64Url, buildMessage, isDeadToken, sendUrl, serviceAccountJwt } from './fcm';

async function testAccount() {
  const pair = await crypto.subtle.generateKey(
    {
      name: 'RSASSA-PKCS1-v1_5',
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: 'SHA-256',
    },
    true,
    ['sign', 'verify'],
  );
  const der = new Uint8Array(await crypto.subtle.exportKey('pkcs8', pair.privateKey));
  let bin = '';
  for (const b of der) bin += String.fromCharCode(b);
  const pem = `-----BEGIN PRIVATE KEY-----\n${btoa(bin).replace(/(.{64})/g, '$1\n')}\n-----END PRIVATE KEY-----\n`;
  return {
    sa: {
      project_id: 'fed-test',
      client_email: 'push@fed-test.iam.gserviceaccount.com',
      private_key: pem,
    },
    pair,
  };
}

const fromB64Url = (s: string) =>
  Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

describe('FCM helpers', () => {
  it('signs a verifiable service-account JWT for the messaging scope', async () => {
    const { sa, pair } = await testAccount();
    const jwt = await serviceAccountJwt(sa, 1_800_000_000);
    const [h, c, s] = jwt.split('.');
    expect(JSON.parse(new TextDecoder().decode(fromB64Url(h ?? '')))).toEqual({
      alg: 'RS256',
      typ: 'JWT',
    });
    expect(JSON.parse(new TextDecoder().decode(fromB64Url(c ?? '')))).toEqual({
      iss: sa.client_email,
      scope: 'https://www.googleapis.com/auth/firebase.messaging',
      aud: 'https://oauth2.googleapis.com/token',
      iat: 1_800_000_000,
      exp: 1_800_003_600,
    });
    const ok = await crypto.subtle.verify(
      'RSASSA-PKCS1-v1_5',
      pair.publicKey,
      fromB64Url(s ?? ''),
      new TextEncoder().encode(`${h ?? ''}.${c ?? ''}`),
    );
    expect(ok).toBe(true);
  });

  it('builds a message that opens the right screen', () => {
    const m = buildMessage('tok', {
      id: 'n1',
      kind: 'draw_win',
      title: '🎉 مبروك! كسبت',
      body: 'كسبت «كارت»',
      data: { route: '/rewards/draw/r1', round_id: 'x' },
    });
    expect(m.message.data).toEqual({ id: 'n1', kind: 'draw_win', route: '/rewards/draw/r1' });
    expect(m.message.notification).toEqual({ title: '🎉 مبروك! كسبت', body: 'كسبت «كارت»' });
    expect(
      buildMessage('t', { id: 'n', kind: 'points', title: '', body: '', data: null }).message.data
        .route,
    ).toBe('/notifications');
  });

  it('puts the unread count on the app icon', () => {
    const n = { id: 'n', kind: 'ad_new', title: 'إعلان جديد', body: 'عرض', data: null };
    const m = buildMessage('t', n, 7).message;
    expect(m.android.notification).toMatchObject({ notification_count: 7 });
    expect(m.apns.payload.aps).toMatchObject({ badge: 7 });
    expect(buildMessage('t', n).message.android.notification).not.toHaveProperty(
      'notification_count',
    );
  });

  it('recognises tokens that will never work again', () => {
    expect(isDeadToken(404, '')).toBe(true);
    expect(
      isDeadToken(
        400,
        '{"error":{"status":"INVALID_ARGUMENT","message":"The registration token is not a valid FCM registration token"}}',
      ),
    ).toBe(true);
    expect(isDeadToken(403, '{"details":[{"errorCode":"UNREGISTERED"}]}')).toBe(true);
    expect(isDeadToken(500, 'INTERNAL')).toBe(false);
    expect(isDeadToken(429, 'QUOTA_EXCEEDED')).toBe(false);
  });

  it('encodes base64url and the send URL', () => {
    expect(base64Url('{"a":1}')).toBe('eyJhIjoxfQ');
    expect(sendUrl('p1')).toBe('https://fcm.googleapis.com/v1/projects/p1/messages:send');
  });
});

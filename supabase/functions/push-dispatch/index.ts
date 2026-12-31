// Sends pending pushes (user_notifications.push and not yet pushed): FCM HTTP v1 for the app, Web Push
// for browsers and iPhones.
// Called every minute by public.dispatch_push() (pg_cron + pg_net) with x-dispatch-secret.
// Secrets (never in the repo): PUSH_DISPATCH_SECRET, FCM_SERVICE_ACCOUNT (JSON),
// WEB_PUSH_KEY (made in «الإدارة» ← «رجوع الأعضاء»; without it browsers are left out).
// SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided to Edge Functions by Supabase.
import { createClient } from 'npm:@supabase/supabase-js@2.120.0';
import {
  accessToken,
  buildMessage,
  isDeadToken,
  sendUrl,
  type PendingNotification,
  type ServiceAccount,
} from '../_shared/fcm.ts';
import { parseSubscription, readVapidKey, sendWebPush, webMessage } from '../_shared/webpush.ts';

// Ids/phones per request: keeps each URL a few KB.
const CHUNK = 100;
const chunks = <T>(xs: readonly T[], n: number): T[][] =>
  Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, (i + 1) * n));

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  const secret = Deno.env.get('PUSH_DISPATCH_SECRET');
  if (!secret || req.headers.get('x-dispatch-secret') !== secret)
    return json({ error: 'unauthorized' }, 401);

  const rawAccount = Deno.env.get('FCM_SERVICE_ACCOUNT');
  if (!rawAccount) return json({ error: 'FCM_SERVICE_ACCOUNT is not set' }, 503);
  const account = JSON.parse(rawAccount) as ServiceAccount;

  const supabase = createClient(
    Deno.env.get('SUPABASE_URL') ?? '',
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
    {
      auth: { persistSession: false },
    },
  );

  // Claim a batch first so overlapping runs never send twice.
  const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  const { data: pending, error: pendingError } = await supabase
    .from('user_notifications')
    .select('id')
    .eq('push', true)
    .is('pushed_at', null)
    .gt('created_at', since)
    // A new ad's push is spread over 2 minutes: send only what is due (push_at is null for
    // every other kind).
    .or(`push_at.is.null,push_at.lte.${new Date().toISOString()}`)
    .order('created_at')
    .limit(1000);
  if (pendingError) return json({ error: pendingError.message }, 500);
  if (!pending?.length) return json({ sent: 0 });

  // Claim and look up in chunks: 1000 ids in one URL is ~38 KB, over the gateway's header
  // limit ("Request headers too large"), which stopped every push from 11 Dec 21:28 UTC.
  const claimed: (PendingNotification & { id: string; phone: string })[] = [];
  for (const ids of chunks(
    pending.map((p) => p.id as string),
    CHUNK,
  )) {
    const { data, error: claimError } = await supabase
      .from('user_notifications')
      .update({ pushed_at: new Date().toISOString() })
      .in('id', ids)
      .is('pushed_at', null)
      .select('id, phone, kind, title, body, data');
    // Still send what earlier chunks claimed; the rest stays pending for the next run.
    if (claimError) {
      console.error('claim failed', claimError.message);
      break;
    }
    claimed.push(...((data ?? []) as (PendingNotification & { id: string; phone: string })[]));
  }
  if (!claimed.length) return json({ sent: 0 });

  const phones = [...new Set(claimed.map((n) => n.phone))];
  const tokens: { token: string; phone: string }[] = [];
  for (const part of chunks(phones, CHUNK)) {
    const { data } = await supabase.from('push_tokens').select('token, phone').in('phone', part);
    tokens.push(...((data ?? []) as { token: string; phone: string }[]));
  }
  if (!tokens.length) return json({ sent: 0, withoutDevice: claimed.length });

  // The number on the app icon: each member's unread notifications.
  const { data: unreadRows } = await supabase.rpc('push_unread_counts', { p_phones: phones });
  const unread = new Map<string, number>(
    ((unreadRows as { phone: string; unread: number }[] | null) ?? []).map((r) => [
      r.phone,
      Number(r.unread),
    ]),
  );

  // One of the two not working (a wrong key, Google down) must not stop the other.
  const bearer = tokens.some((t) => !t.token.startsWith('{'))
    ? await accessToken(account).catch((e: unknown) => {
        console.error('fcm sign-in failed', String(e));
        return null;
      })
    : null;
  const webSecret = Deno.env.get('WEB_PUSH_KEY');
  const webKey = webSecret
    ? await readVapidKey(webSecret).catch(() => {
        console.error('WEB_PUSH_KEY is not valid');
        return null;
      })
    : null;
  let sent = 0;
  let failed = 0;
  const dead: string[] = [];

  const send = async (n: PendingNotification & { phone: string }, token: string) => {
    const count = unread.get(n.phone) ?? 0;
    const browser = parseSubscription(token);
    if (browser === 'bad') return { ok: false, dead: true };
    if (browser) {
      if (!webKey) return { ok: false, dead: false };
      const res = await sendWebPush(webKey, browser, webMessage(n, count));
      if (!res.ok && !res.dead) console.error('web push refused', res.status);
      return res;
    }
    if (!bearer) return { ok: false, dead: false };
    const res = await fetch(sendUrl(account.project_id), {
      method: 'POST',
      headers: { Authorization: `Bearer ${bearer}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(buildMessage(token, n, count)),
    });
    return res.ok
      ? { ok: true, dead: false }
      : { ok: false, dead: isDeadToken(res.status, await res.text()) };
  };

  // A message for everyone goes to many at once: send 20 at a time instead of one by one.
  const jobs = claimed.flatMap((n) =>
    tokens.filter((x) => x.phone === n.phone).map((t) => ({ n, token: t.token })),
  );
  for (let i = 0; i < jobs.length; i += 20) {
    await Promise.all(
      jobs.slice(i, i + 20).map(async ({ n, token }) => {
        const res = await send(n, token).catch(() => ({ ok: false, dead: false }));
        if (res.ok) sent += 1;
        else failed += 1;
        if (res.dead) dead.push(token);
      }),
    );
  }
  // One request each: a browser's token is ~400 characters, too long for a list in one URL.
  for (const token of new Set(dead)) await supabase.from('push_tokens').delete().eq('token', token);
  return json({ sent, failed, removedTokens: dead.length });
});

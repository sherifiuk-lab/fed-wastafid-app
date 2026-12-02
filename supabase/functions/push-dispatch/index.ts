// Sends pending pushes (user_notifications.push and not yet pushed) through FCM HTTP v1.
// Called every minute by public.dispatch_push() (pg_cron + pg_net) with x-dispatch-secret.
// Secrets (never in the repo): PUSH_DISPATCH_SECRET, FCM_SERVICE_ACCOUNT (JSON).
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

  const { data: claimed, error: claimError } = await supabase
    .from('user_notifications')
    .update({ pushed_at: new Date().toISOString() })
    .in(
      'id',
      pending.map((p) => p.id),
    )
    .is('pushed_at', null)
    .select('id, phone, kind, title, body, data');
  if (claimError) return json({ error: claimError.message }, 500);
  if (!claimed?.length) return json({ sent: 0 });

  const phones = [...new Set(claimed.map((n) => n.phone as string))];
  const { data: tokens } = await supabase
    .from('push_tokens')
    .select('token, phone')
    .in('phone', phones);
  if (!tokens?.length) return json({ sent: 0, withoutDevice: claimed.length });

  // The number on the app icon: each member's unread notifications.
  const { data: unreadRows } = await supabase.rpc('push_unread_counts', { p_phones: phones });
  const unread = new Map<string, number>(
    ((unreadRows as { phone: string; unread: number }[] | null) ?? []).map((r) => [
      r.phone,
      Number(r.unread),
    ]),
  );

  const bearer = await accessToken(account);
  let sent = 0;
  let failed = 0;
  const dead: string[] = [];
  // A new ad goes to every member at once: send 20 at a time instead of one by one.
  const jobs = (claimed as (PendingNotification & { phone: string })[]).flatMap((n) =>
    tokens.filter((x) => x.phone === n.phone).map((t) => ({ n, token: t.token as string })),
  );
  for (let i = 0; i < jobs.length; i += 20) {
    await Promise.all(
      jobs.slice(i, i + 20).map(async ({ n, token }) => {
        const res = await fetch(sendUrl(account.project_id), {
          method: 'POST',
          headers: { Authorization: `Bearer ${bearer}`, 'Content-Type': 'application/json' },
          body: JSON.stringify(buildMessage(token, n, unread.get(n.phone) ?? 0)),
        });
        if (res.ok) {
          sent += 1;
          return;
        }
        failed += 1;
        if (isDeadToken(res.status, await res.text())) dead.push(token);
      }),
    );
  }
  if (dead.length) await supabase.from('push_tokens').delete().in('token', dead);
  return json({ sent, failed, removedTokens: dead.length });
});

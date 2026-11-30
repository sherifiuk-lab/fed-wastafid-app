import { decodeRefCode, encodeRefCode } from './refCode';
import { digitsOnly } from './phone';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** URL parameters an app launch can carry (HANDOFF §5). Old links must keep working. */
export interface LaunchParams {
  /** Owner of the link (`r` / `ref`), decoded to a phone. */
  refPhone: string | null;
  /** Optional display name of the link owner (`n`). */
  refName: string;
  /** Ad to open (`ad`). */
  adId: string | null;
  /** Legacy admin WhatsApp override (`a` / `root` / `to`). */
  adminPhone: string | null;
  /** Custom title (`t` / `title`). */
  title: string;
  /** `admin=1` opens the admin sign-in. */
  adminRequested: boolean;
}

export function parseLaunchParams(search: string): LaunchParams {
  const q = new URLSearchParams(search);
  const ad = (q.get('ad') ?? '').trim();
  const admin = digitsOnly(q.get('a') ?? q.get('root') ?? q.get('to') ?? '');
  return {
    refPhone: decodeRefCode(q.get('r') ?? q.get('ref')),
    refName: (q.get('n') ?? '').trim().slice(0, 80),
    adId: UUID_RE.test(ad) ? ad.toLowerCase() : null,
    adminPhone: admin.length >= 8 ? admin : null,
    title: (q.get('t') ?? q.get('title') ?? '').trim().slice(0, 120),
    adminRequested: q.get('admin') === '1',
  };
}

/** `invited_by` label stored with a new account: "Name (phone)" or just the phone. */
export function inviterLabel(params: Pick<LaunchParams, 'refPhone' | 'refName'>): string | null {
  if (!params.refPhone) return null;
  return params.refName ? `${params.refName} (${params.refPhone})` : params.refPhone;
}

/** First http(s) candidate, without query or hash. */
export function resolvePublicBase(
  candidates: readonly (string | null | undefined)[],
): string | null {
  for (const candidate of candidates) {
    const value = (candidate ?? '').trim();
    if (/^https?:\/\//i.test(value)) return value.split('#')[0]?.split('?')[0] ?? null;
  }
  return null;
}

/** Personal link: base + ?r=<code>&v=2 (+ &ad=<uuid>). `v=2` refreshes WhatsApp's preview cache. */
export function buildPersonalLink(base: string, phone: string, adId?: string | null): string {
  const params = new URLSearchParams();
  params.set('r', encodeRefCode(phone));
  params.set('v', '2');
  if (adId) params.set('ad', adId);
  return `${base}?${params.toString()}`;
}

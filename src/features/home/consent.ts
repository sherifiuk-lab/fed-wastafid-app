import { storage } from '@/lib/storage';

/** Same key as the current app (HANDOFF §3.1). */
export const CONSENT_KEY = 'fw_contacts_consent_v1';
const ASK_AGAIN_MS = 3 * 24 * 3600 * 1000;

interface Consent {
  value: 'accepted' | 'later';
  at: number;
}

export async function readConsent(): Promise<Consent | null> {
  return storage.get<Consent>(CONSENT_KEY);
}

export async function saveConsent(value: Consent['value']): Promise<void> {
  await storage.set(CONSENT_KEY, { value, at: Date.now() });
}

/** Ask after sign-up, and again 3 days after "not now". */
export function shouldAskConsent(consent: Consent | null, now = Date.now()): boolean {
  if (!consent) return true;
  if (consent.value === 'accepted') return false;
  return now - consent.at >= ASK_AGAIN_MS;
}

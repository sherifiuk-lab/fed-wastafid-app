import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/types/database';

let memberToken: string | null = null;
let client: SupabaseClient<Database> | null = null;

/** Member session token, sent as `x-fw-token` on every request (HANDOFF §3.1). */
export function setMemberToken(token: string | null): void {
  memberToken = token;
}

const withMemberToken: typeof fetch = (input, init) => {
  const headers = new Headers(init?.headers);
  if (memberToken) headers.set('x-fw-token', memberToken);
  return fetch(input, { ...init, headers });
};

/** Lazily created so tests and builds don't need the env vars. Uses the public anon key only. */
export function getSupabase(): SupabaseClient<Database> {
  if (!client) {
    const url = import.meta.env.VITE_SUPABASE_URL;
    const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;
    if (!url || !anonKey) throw new Error('Missing VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY');
    client = createClient<Database>(url, anonKey, {
      auth: { storageKey: 'fw-admin-auth', detectSessionInUrl: false },
      global: { fetch: withMemberToken },
    });
  }
  return client;
}

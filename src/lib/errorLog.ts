import { Capacitor } from '@capacitor/core';
import { ApiError } from '@/api/errors';
import { getSupabase } from '@/api/client';

/** At most this many reports per app open; the server also caps each network at 20 a minute. */
const MAX_PER_LOAD = 5;
const sent = new Set<string>();

/** Errors that say nothing about the app (browser quirks, extensions, cross-origin scripts). */
const NOISE = /ResizeObserver loop|^Script error\.?$|Non-Error promise rejection captured/i;

export interface ClientErrorReport {
  message: string;
  stack: string;
  page: string;
}

/** The page without its query string: shared links put phone numbers there (?r=…). */
export function pageOf(hash: string): string {
  return (hash || '#/').split('?')[0] ?? '#/';
}

function describe(value: unknown): string {
  try {
    // undefined for a bare undefined or a function, despite the declared string type.
    const text = JSON.stringify(value) as unknown;
    return typeof text === 'string' ? text : 'unknown';
  } catch {
    return 'unknown';
  }
}

/** What gets sent, or null when it should not be (server errors, noise, repeats, too many). */
export function toReport(error: unknown, hash: string): ClientErrorReport | null {
  // Server answers are already in the Supabase logs; offline phones are not a bug.
  if (error instanceof ApiError) return null;
  const message =
    error instanceof Error
      ? `${error.name}: ${error.message}`
      : typeof error === 'string'
        ? error
        : describe(error);
  if (!message || NOISE.test(message)) return null;
  const page = pageOf(hash);
  const key = `${page} ${message}`;
  if (sent.has(key) || sent.size >= MAX_PER_LOAD) return null;
  sent.add(key);
  const stack = error instanceof Error ? (error.stack ?? '') : '';
  return { message, stack: stack.split('\n').slice(0, 12).join('\n'), page };
}

/**
 * Sends a short crash report (no phone, name or token: the server keeps only the member id).
 * Resolves once it is sent, or after `waitMs`: a reload right after it (an old page file after
 * an update) used to cancel the request, so only the CORS preflight ever reached the server.
 */
export function reportClientError(error: unknown, waitMs = 2_000): Promise<void> {
  let report: ClientErrorReport | null;
  try {
    report = toReport(error, window.location.hash);
  } catch {
    report = null;
  }
  if (!report) return Promise.resolve();
  const sending = Promise.resolve()
    .then(() =>
      getSupabase().rpc('log_client_error', {
        p_message: report.message,
        p_stack: report.stack,
        p_page: report.page,
        p_version: __BUNDLE_VERSION__.slice(0, 7),
        p_platform: Capacitor.getPlatform(),
      }),
    )
    .then(
      () => undefined,
      () => undefined,
    );
  const timeout = new Promise<void>((resolve) => {
    window.setTimeout(resolve, waitMs);
  });
  return Promise.race([sending, timeout]);
}

/** Script errors and unhandled promise failures anywhere in the app. */
export function listenForClientErrors(): void {
  window.addEventListener('error', (e) => {
    void reportClientError(e.error ?? e.message);
  });
  window.addEventListener('unhandledrejection', (e) => {
    void reportClientError(e.reason);
  });
}

/** Tests only. */
export function resetClientErrorLog(): void {
  sent.clear();
}

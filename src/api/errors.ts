/** Postgres errcode raised by `_require_me` when the session is missing or not this member's. */
export const SESSION_EXPIRED_CODE = '28000';

/**
 * An error the user can read. Database messages are already Egyptian Arabic (they are part
 * of the RPC contract), so they are shown as-is; `kind` lets the UI react to known cases
 * (`refused`: the picture is not fit to show, so trying again is no use).
 */
export class ApiError extends Error {
  readonly kind: 'session-expired' | 'network' | 'server' | 'refused';

  constructor(message: string, kind: ApiError['kind'] = 'server') {
    super(message);
    this.name = 'ApiError';
    this.kind = kind;
  }
}

interface PostgrestLikeError {
  message?: string;
  code?: string;
}

export function toApiError(error: unknown): ApiError {
  if (error instanceof ApiError) return error;
  const e = (error ?? {}) as PostgrestLikeError;
  const message = typeof e.message === 'string' ? e.message : '';
  if (e.code === SESSION_EXPIRED_CODE) return new ApiError(message, 'session-expired');
  if (!e.code && /fetch|network|load failed/i.test(message)) return new ApiError('', 'network');
  return new ApiError(message, 'server');
}

export function isSessionExpired(error: unknown): boolean {
  return error instanceof ApiError && error.kind === 'session-expired';
}

/** The RPC is not deployed yet (older database): callers fall back to the previous version. */
export function isMissingRpc(error: unknown): boolean {
  return (
    error instanceof ApiError && /could not find the function|schema cache/i.test(error.message)
  );
}

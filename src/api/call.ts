import { toApiError } from './errors';

/** Awaits a Supabase builder and turns any failure into an ApiError. */
export async function call<T>(promise: PromiseLike<{ data: T; error: unknown }>): Promise<T> {
  let result: { data: T; error: unknown };
  try {
    result = await promise;
  } catch (e) {
    throw toApiError(e);
  }
  if (result.error) throw toApiError(result.error);
  return result.data;
}

import { z } from 'zod';
import { call } from './call';
import { getSupabase } from './client';

/** «الحماية»: forbidden words, and who tried to post something not fit to show. */

const guardSchema = z.object({
  words_on: z.boolean(),
  media_on: z.boolean(),
  words: z.array(z.string()),
  refused: z.array(
    z.object({
      id: z.coerce.number(),
      kind: z.enum(['photo', 'video', 'live']),
      at: z.string(),
      name: z.string(),
      phone: z.string(),
    }),
  ),
});
export type Guard = z.infer<typeof guardSchema>;

export async function getGuard(): Promise<Guard> {
  return guardSchema.parse(await call(getSupabase().rpc('admin_guard')));
}

/** Several at once: one a line, or with commas. Answers how many are new. */
export async function addBadWords(words: string): Promise<number> {
  return z.coerce
    .number()
    .parse(await call(getSupabase().rpc('admin_bad_words_add', { p_words: words })));
}

export async function removeBadWord(word: string): Promise<void> {
  await call(getSupabase().rpc('admin_bad_word_remove', { p_word: word }));
}

/** The word that would stop this sentence, or null. */
export async function tryBadWord(text: string): Promise<string | null> {
  return z
    .string()
    .nullish()
    .transform((x) => x ?? null)
    .parse(await call(getSupabase().rpc('admin_bad_word_try', { p_text: text })));
}

export async function setGuard(what: 'words' | 'media', on: boolean): Promise<void> {
  await call(
    getSupabase()
      .from('settings')
      .upsert([{ key: `guard_${what}_on`, value: on ? 1 : 0 }], { onConflict: 'key' }),
  );
}

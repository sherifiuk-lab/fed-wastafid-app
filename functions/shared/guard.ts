/**
 * «الحماية»: is there pornography in this picture? Asked before a photo is stored
 * (functions/api/media/upload.ts), before a video goes up (functions/api/media/look.ts) and
 * during a broadcast (functions/api/live). Not a route: nothing here answers a request.
 *
 * Clef Flash answers with a probability. When it can't, Gemma answers yes or no; when neither
 * can, the answer is null and the picture is let through: a busy AI must not stop the app.
 */

export interface AiBinding {
  run(model: string, inputs: unknown): Promise<unknown>;
}

export const JUDGE = '@cf/cloudflare/clef-flash';
export const SECOND = '@cf/google/gemma-4-26b-a4b-it';
/** Sure enough to say no. */
export const SURE = 0.75;
/** The model takes pictures up to this size. */
export const MAX_LOOK = 4 * 1024 * 1024;
const TIMEOUT_MS = 8000;

const QUESTION =
  'Does any part of the picture show pornography: a sexual act, sexual nudity, or uncovered genitals, buttocks or female nipples? ' +
  'Ordinary photos of people, faces, families, bare arms or legs, swimwear, sport, babies, breastfeeding, medicine, products and advertisements are NOT.';

export interface Verdict {
  bad: boolean;
  by: string;
}

function dataUrl(bytes: Uint8Array, type: string): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000)
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return `data:${type};base64,${btoa(bin)}`;
}

function inTime<T>(work: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, no) => {
    timer = setTimeout(() => {
      no(new Error('too slow'));
    }, TIMEOUT_MS);
  });
  return Promise.race([work, late]).finally(() => {
    clearTimeout(timer);
  });
}

async function judge(ai: AiBinding, url: string): Promise<boolean> {
  const out = (await inTime(
    ai.run(JUDGE, {
      model: 'clef-flash',
      state: 'A picture a member wants to post in a family social app.',
      images: [url],
      questions: { sexual: { type: 'noul', instructions: QUESTION } },
    }),
  )) as { answers?: { sexual?: { noul?: unknown } } } | null;
  const p = out?.answers?.sexual?.noul;
  if (typeof p !== 'number') throw new Error('no answer');
  return p >= SURE;
}

async function second(ai: AiBinding, url: string): Promise<boolean> {
  const out = (await inTime(
    ai.run(SECOND, {
      messages: [
        {
          role: 'user',
          content: [
            { type: 'text', text: `${QUESTION} Answer with one word only: YES or NO.` },
            { type: 'image_url', image_url: { url } },
          ],
        },
      ],
      max_completion_tokens: 5,
      temperature: 0,
      chat_template_kwargs: { enable_thinking: false },
    }),
  )) as { response?: unknown; choices?: { message?: { content?: unknown } }[] } | null;
  const said = out?.choices?.[0]?.message?.content ?? out?.response;
  const word =
    typeof said === 'string' ? /\b(yes|no)\b/i.exec(said)?.[1]?.toLowerCase() : undefined;
  if (!word) throw new Error('no answer');
  return word === 'yes';
}

/** Null: nobody could look at it. */
export async function lookAt(
  ai: AiBinding | undefined,
  bytes: Uint8Array,
  type: string,
): Promise<Verdict | null> {
  if (!ai || !/^image\/(jpeg|png|webp)$/.test(type) || bytes.length === 0) return null;
  if (bytes.length > MAX_LOOK) return null;
  const url = dataUrl(bytes, type);
  for (const [by, ask] of [
    [JUDGE, judge],
    [SECOND, second],
  ] as const) {
    try {
      return { bad: await ask(ai, url), by };
    } catch (e) {
      console.error('guard', by, e instanceof Error ? e.message : e);
    }
  }
  return null;
}

/** A call to the database with the public key. */
export async function guardRpc(
  env: { SUPABASE_URL: string; SUPABASE_PUBLISHABLE_KEY: string },
  fn: string,
  args: Record<string, unknown>,
): Promise<unknown> {
  const res = await fetch(`${env.SUPABASE_URL.replace(/\/$/, '')}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: { apikey: env.SUPABASE_PUBLISHABLE_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify(args),
  });
  if (!res.ok) throw new Error(`${fn} ${String(res.status)}`);
  return res.json().catch(() => null);
}

export const REFUSED = 'مينفعش ننشر ده: فيه محتوى مش لائق';

/**
 * May this ticket's picture go up? Null = yes. The database says whether to look at all (the
 * admin can turn it off) and how often one ticket may be looked at.
 */
export async function guardPicture(
  env: { AI?: AiBinding; SUPABASE_URL: string; SUPABASE_PUBLISHABLE_KEY: string },
  path: string,
  bytes: Uint8Array,
  type: string,
): Promise<string | null> {
  let may: unknown;
  try {
    may = await guardRpc(env, 'media_look', { p_path: path });
  } catch {
    return null;
  }
  if (may === 'no') return 'إذن الرفع انتهى، جرّب تاني';
  if (may !== 'look') return null;
  const verdict = await lookAt(env.AI, bytes, type);
  if (!verdict?.bad) return null;
  await guardRpc(env, 'media_refused', { p_path: path }).catch(() => null);
  return REFUSED;
}

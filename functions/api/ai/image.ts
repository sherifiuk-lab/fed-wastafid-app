/**
 * POST /api/ai/image  (Cloudflare Pages Function)  — «✨ صورة بالذكاء الاصطناعي»
 *
 * Form fields: ticket (from ai_image_ticket), prompt (the member's words, usually Arabic),
 * image (JPEG, only to change the post's photo). Answers the picture as image/jpeg, or
 * {"error": "..."} in Arabic.
 *
 * 1. claim_ai_image uses the ticket up (publishable key; no secret anywhere).
 * 2. Llama turns the words into a detailed English prompt, and says no to anything not
 *    fit for a family app.
 * 3. FLUX.2 [klein] draws it in the feed's portrait shape, or changes the given photo.
 * 4. ai_image_done counts it for the member's 3 a day.
 * Workers AI is bound as AI in wrangler.toml.
 */

export interface AiBinding {
  run(model: string, inputs: unknown): Promise<unknown>;
}

export interface Env {
  AI: AiBinding;
  SUPABASE_URL: string;
  SUPABASE_PUBLISHABLE_KEY: string;
}

export const WRITER = '@cf/meta/llama-3.3-70b-instruct-fp8-fast';
export const PAINTER = '@cf/black-forest-labs/flux-2-klein-4b';
/** The feed's tallest shape, 4:5 (src/features/khawater/photo.ts): the model wants steps of 16. */
export const WIDTH = 832;
export const HEIGHT = 1040;
export const MAX_WORDS = 600;
export const MAX_PHOTO = 8 * 1024 * 1024;

const TICKET_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const CORS = {
  // The ticket is the permission, so the site and the Android/iOS app may call.
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Max-Age': '86400',
};

function reply(status: number, error: string): Response {
  return new Response(JSON.stringify({ error }), {
    status,
    headers: {
      ...CORS,
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

async function rpc(env: Env, fn: string, args: Record<string, unknown>): Promise<Response> {
  return fetch(`${env.SUPABASE_URL.replace(/\/$/, '')}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: { apikey: env.SUPABASE_PUBLISHABLE_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify(args),
  });
}

/** Uses the ticket up. Returns its kind, or an error text. */
async function claim(env: Env, ticket: string): Promise<{ kind: string } | { error: string }> {
  let res: Response;
  try {
    res = await rpc(env, 'claim_ai_image', { p_ticket: ticket });
  } catch {
    return { error: 'تعذر الاتصال، جرّب تاني' };
  }
  const body = (await res.json().catch(() => null)) as unknown;
  if (res.ok && (body === 'create' || body === 'edit')) return { kind: body };
  const message = (body as { message?: unknown } | null)?.message;
  return { error: typeof message === 'string' && message ? message : 'إذن الصورة انتهى، جرّب تاني' };
}

export const SYSTEM = `You write prompts for an image model inside a family-friendly Egyptian social app.
The member wrote a request, usually in Egyptian Arabic. Reply with JSON only: {"ok": true, "prompt": "..."} or {"ok": false}.
"ok" is false if the request asks for nudity or sexual content, gore or violence, hate or insults, drugs, weapons aimed at people, or real public figures, politicians or celebrities.
Otherwise "prompt" is a detailed English prompt of 40 to 80 words for exactly what the member asked, as a professional, beautiful picture: subject, setting, light, colours, mood, and the style (a photograph with the camera and lens, unless they asked for a drawing or another style). Keep Egyptian and Arab cultural details. No text, letters or logos in the picture unless they asked for them.`;

export const EDIT_SYSTEM = `You write edit instructions for an image model inside a family-friendly Egyptian social app.
The member wants to change their photo and wrote what to change, usually in Egyptian Arabic. Reply with JSON only: {"ok": true, "prompt": "..."} or {"ok": false}.
"ok" is false if the change asks for nudity or sexual content, gore or violence, hate or insults, drugs, weapons aimed at people, or real public figures, politicians or celebrities.
Otherwise "prompt" is one clear English instruction (at most 50 words) that describes the change and says to keep everything else in the photo the same.`;

/** The member's words as an English prompt, or null when refused. */
export async function writePrompt(env: Env, words: string, edit: boolean): Promise<string | null> {
  const out = (await env.AI.run(WRITER, {
    messages: [
      { role: 'system', content: edit ? EDIT_SYSTEM : SYSTEM },
      { role: 'user', content: words },
    ],
    max_tokens: 300,
    temperature: 0.4,
  })) as { response?: unknown };
  let answer: unknown = out.response;
  if (typeof answer === 'string') {
    const json = /\{[\s\S]*\}/.exec(answer)?.[0];
    try {
      answer = json ? (JSON.parse(json) as unknown) : null;
    } catch {
      answer = null;
    }
  }
  const a = answer as { ok?: unknown; prompt?: unknown } | null;
  return a?.ok === true && typeof a.prompt === 'string' && a.prompt.trim() ? a.prompt.trim() : null;
}

/** FLUX.2 [klein] takes a form: the prompt, the size, and the photo to change (if any). */
export async function paint(
  env: Env,
  prompt: string,
  photo: Blob | null,
): Promise<Uint8Array<ArrayBuffer>> {
  const form = new FormData();
  form.append('prompt', prompt);
  form.append('width', String(WIDTH));
  form.append('height', String(HEIGHT));
  if (photo) form.append('input_image_0', photo, 'photo.jpg');
  const packed = new Response(form);
  const out = (await env.AI.run(PAINTER, {
    multipart: { body: packed.body, contentType: packed.headers.get('content-type') ?? '' },
  })) as { image?: unknown };
  if (typeof out.image !== 'string' || !out.image) throw new Error('no image');
  const bin = atob(out.image);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

export async function handleImage(request: Request, env: Env): Promise<Response> {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (request.method !== 'POST') return reply(405, 'method not allowed');

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return reply(400, 'طلب غير صحيح');
  }
  const ticket = form.get('ticket');
  const words = form.get('prompt');
  const photo = form.get('image');
  if (typeof ticket !== 'string' || !TICKET_RE.test(ticket)) return reply(400, 'طلب غير صحيح');
  if (typeof words !== 'string' || !words.trim()) return reply(400, 'اكتب وصف للصورة الأول');
  if (words.length > MAX_WORDS) return reply(400, 'الوصف طويل، اختصره شوية');
  // A file field (not text); checked by shape, as test runners bring their own Blob.
  const base = typeof photo === 'object' && photo !== null && photo.size > 0 ? photo : null;
  if (base && (base.size > MAX_PHOTO || !base.type.startsWith('image/'))) {
    return reply(400, 'الصورة مش مناسبة للتعديل');
  }

  const claimed = await claim(env, ticket);
  if ('error' in claimed) return reply(403, claimed.error);
  const edit = claimed.kind === 'edit';
  if (edit && !base) return reply(400, 'مفيش صورة نعدّل عليها');

  let prompt: string | null;
  try {
    prompt = await writePrompt(env, words.trim(), edit);
  } catch {
    return reply(503, 'خدمة الصور مشغولة دلوقتي، جرّب كمان شوية');
  }
  if (!prompt) return reply(422, 'مينفعش نعمل الصورة دي، جرّب وصف تاني');

  let jpeg: Uint8Array<ArrayBuffer>;
  try {
    jpeg = await paint(env, prompt, edit ? base : null);
  } catch {
    // Cloudflare's free allowance for today is used up, or the model is busy.
    return reply(503, 'خدمة الصور مشغولة أو خلص رصيدها النهارده، جرّب بعدين');
  }
  await rpc(env, 'ai_image_done', { p_ticket: ticket }).catch(() => null);
  return new Response(jpeg, {
    status: 200,
    headers: { ...CORS, 'Content-Type': 'image/jpeg', 'Cache-Control': 'no-store' },
  });
}

export const onRequest = (context: { request: Request; env: Env }): Promise<Response> =>
  handleImage(context.request, context.env);

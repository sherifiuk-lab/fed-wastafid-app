import { getSharePicture, setSharePicture, uploadPostPhoto, type Post } from '@/api/posts';
import { PRESETS, isBg } from './backgrounds';

/** Facebook's and WhatsApp's link-preview shape. */
export const W = 1200;
export const H = 630;
const FONT = "-apple-system, 'SF Arabic', 'Segoe UI', Roboto, 'Noto Sans Arabic', sans-serif";

function colours(bg: string | null): [string, string] {
  if (!isBg(bg)) return PRESETS.g1 ?? ['#00806a', '#004d40'];
  return PRESETS[bg] ?? (bg.split(',') as [string, string]);
}

/** Lines that fit «width», keeping the writer's own line breaks. */
export function wrap(text: string, width: number, measure: (s: string) => number): string[] {
  const out: string[] = [];
  for (const para of text.split(/\n+/)) {
    let line = '';
    for (const word of para.split(/\s+/).filter(Boolean)) {
      const next = line ? `${line} ${word}` : word;
      if (line && measure(next) > width) {
        out.push(line);
        line = word;
      } else line = next;
    }
    if (line) out.push(line);
  }
  return out;
}

/**
 * The post as a 1200 × 630 picture, like its card in the app: the colour (or the brand green for
 * plain words), the words in white in the middle, the author and «فيد واستفيد» under them.
 */
export async function drawSharePicture(post: Pick<Post, 'body' | 'bg' | 'author'>): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('no-canvas');
  const [a, b] = colours(post.bg);
  const g = ctx.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, a);
  g.addColorStop(1, b);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  // The two soft circles of the colour cards.
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  ctx.beginPath();
  ctx.arc(W * 0.12, H * 0.18, 120, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.1)';
  ctx.beginPath();
  ctx.arc(W * 0.92, H * 0.88, 190, 0, Math.PI * 2);
  ctx.fill();

  ctx.direction = 'rtl';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffffff';

  // The biggest size at which the words fit in 5 lines; past that, cut with «…».
  const words = post.body.trim();
  const box = { w: W - 200, top: 70, bottom: H - 130 };
  let size = 68;
  let lines: string[] = [];
  for (; size >= 36; size -= 4) {
    ctx.font = `800 ${String(size)}px ${FONT}`;
    lines = wrap(words, box.w, (s) => ctx.measureText(s).width);
    if (lines.length * size * 1.6 <= box.bottom - box.top) break;
  }
  const most = Math.max(1, Math.floor((box.bottom - box.top) / (size * 1.6)));
  if (lines.length > most) {
    lines = lines.slice(0, most);
    let last = lines[most - 1] ?? '';
    while (last && ctx.measureText(`${last}…`).width > box.w) last = last.slice(0, -1);
    lines[most - 1] = `${last.trimEnd()}…`;
  }
  const lineH = size * 1.6;
  const mid = (box.top + box.bottom) / 2;
  lines.forEach((line, i) => {
    ctx.fillText(line, W / 2, mid + (i - (lines.length - 1) / 2) * lineH);
  });

  // Under the words: who wrote it, and the app.
  ctx.font = `700 30px ${FONT}`;
  ctx.globalAlpha = 0.92;
  ctx.textAlign = 'right';
  ctx.fillText(`— ${post.author.name}`, W - 64, H - 62);
  ctx.textAlign = 'left';
  ctx.direction = 'ltr';
  ctx.font = `800 30px ${FONT}`;
  ctx.fillText('🎁 فيد واستفيد', 64, H - 62);
  ctx.globalAlpha = 1;

  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('no-blob'))),
      'image/jpeg',
      0.9,
    );
  });
}

const done = new Set<string>();

/**
 * My public words-only post gets its picture for link previews, once: drawn here, uploaded
 * like a photo and saved on the post. Quiet: if anything fails, the preview shows the logo.
 */
export async function ensureSharePicture(phone: string, post: Post): Promise<void> {
  if (!post.mine || post.visibility !== 'public' || post.hidden || post.image || post.reel) return;
  // Only a video link: no words to draw.
  if (!post.body) return;
  const key = `${post.id}\n${post.bg ?? ''}\n${post.body}`;
  if (done.has(key)) return;
  done.add(key);
  try {
    if (await getSharePicture(post.id)) return;
    const url = await uploadPostPhoto(phone, await drawSharePicture(post));
    await setSharePicture(phone, post.id, url);
  } catch {
    done.delete(key);
  }
}

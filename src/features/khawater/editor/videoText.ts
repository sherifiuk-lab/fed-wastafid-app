/** Words on a video. The same picture is shown while editing and drawn into the published file. */

export const TEXT_STYLES = ['fill', 'plain', 'frame'] as const;
export type TextStyle = (typeof TEXT_STYLES)[number];

/** White, black, gold, red, green, blue, purple. */
export const TEXT_COLOURS = [
  '#ffffff',
  '#111111',
  '#f2b100',
  '#ff3b5c',
  '#00a884',
  '#2e6f9f',
  '#6c4ab6',
] as const;

export const TEXT_MAX = 120;
export const TEXTS_MAX = 5;
export const MIN_SCALE = 0.4;
export const MAX_SCALE = 4;

export interface VideoText {
  id: number;
  text: string;
  style: TextStyle;
  colour: string;
  /** Its middle, as a part of the picture's width and height. */
  x: number;
  y: number;
  scale: number;
  /** Radians. */
  angle: number;
}

/** Letter size at scale 1, as a part of the picture's shorter side. */
const FONT = 0.08;
const WRAP = 0.86;

/** Words that read on this colour. */
export const inkOn = (colour: string): string =>
  colour === '#ffffff' ? '#111111' : colour === '#f2b100' ? '#3a2a00' : '#ffffff';

/** Breaks each written line where it gets too wide; one long word stays whole. */
export function wrapLines(
  text: string,
  width: number,
  measure: (line: string) => number,
): string[] {
  const out: string[] = [];
  for (const row of text.split('\n')) {
    let line = '';
    for (const word of row.split(/\s+/).filter(Boolean)) {
      const next = line ? `${line} ${word}` : word;
      if (line && measure(next) > width) {
        out.push(line);
        line = word;
      } else {
        line = next;
      }
    }
    out.push(line);
  }
  return out;
}

/** The text as a picture, for a video of this size. */
export function textPicture(t: VideoText, videoW: number, videoH: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;
  const size = Math.min(videoW, videoH) * FONT * t.scale;
  const font = `800 ${String(size)}px ${getComputedStyle(document.body).fontFamily}`;
  ctx.font = font;
  const lines = wrapLines(t.text.trim(), videoW * WRAP * t.scale, (l) => ctx.measureText(l).width);
  const lineH = size * 1.4;
  const padX = size * 0.65;
  const padY = size * 0.35;
  const wide = Math.max(size, ...lines.map((l) => ctx.measureText(l).width));
  canvas.width = Math.ceil(wide + padX * 2);
  canvas.height = Math.ceil(lineH * lines.length + padY * 2);
  // A canvas forgets everything when its size changes.
  ctx.font = font;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.direction = /[\u0590-\u08ff]/.test(t.text) ? 'rtl' : 'ltr';
  if (t.style !== 'plain') {
    const line = t.style === 'frame' ? size * 0.09 : 0;
    const r = size * 0.45;
    const [x, y, w, h] = [line / 2, line / 2, canvas.width - line, canvas.height - line];
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
    if (t.style === 'fill') {
      ctx.fillStyle = t.colour;
      ctx.fill();
    } else {
      ctx.strokeStyle = t.colour;
      ctx.lineWidth = line;
      ctx.stroke();
    }
  }
  if (t.style !== 'fill') {
    ctx.shadowColor = t.colour === '#111111' ? 'rgb(255 255 255 / 0.7)' : 'rgb(0 0 0 / 0.6)';
    ctx.shadowBlur = size * 0.16;
  }
  ctx.fillStyle = t.style === 'fill' ? inkOn(t.colour) : t.colour;
  lines.forEach((l, i) => {
    ctx.fillText(l, canvas.width / 2, padY + lineH * (i + 0.5));
  });
  return canvas;
}

/** All the words on one clear picture as big as the video, ready to lay over each frame. */
export function textLayer(texts: VideoText[], w: number, h: number): HTMLCanvasElement | null {
  const shown = texts.filter((t) => t.text.trim());
  if (shown.length === 0) return null;
  const layer = document.createElement('canvas');
  layer.width = w;
  layer.height = h;
  const ctx = layer.getContext('2d');
  if (!ctx) return null;
  for (const t of shown) {
    const pic = textPicture(t, w, h);
    ctx.save();
    ctx.translate(t.x * w, t.y * h);
    ctx.rotate(t.angle);
    ctx.drawImage(pic, -pic.width / 2, -pic.height / 2);
    ctx.restore();
  }
  return layer;
}

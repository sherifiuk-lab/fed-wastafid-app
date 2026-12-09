import type { TFunction } from 'i18next';
import type { PublicCard } from '@/api/follows';
import { formatCount } from '@/lib/format';
import { badgeOf } from './badges';

const W = 1080;
const H = 1350;
const FONT =
  '-apple-system, "SF Arabic", "Segoe UI", Roboto, "Noto Sans Arabic", Arial, sans-serif';

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  if (!src) return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      resolve(img);
    };
    img.onerror = () => {
      resolve(null);
    };
    img.src = src;
  });
}

/** «شارك بروفايلك» as a 1080×1350 PNG: the same white profile card the app shows. */
export async function renderShareCard(t: TFunction, card: PublicCard): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('canvas-unavailable');

  ctx.fillStyle = '#F0F2F5';
  ctx.fillRect(0, 0, W, H);
  // The brand band behind the card, like the app's header.
  const band = ctx.createLinearGradient(0, 0, W, 420);
  band.addColorStop(0, '#008069');
  band.addColorStop(1, '#075E54');
  ctx.fillStyle = band;
  ctx.fillRect(0, 0, W, 420);

  ctx.shadowColor = 'rgba(0,0,0,0.12)';
  ctx.shadowBlur = 40;
  ctx.shadowOffsetY = 12;
  ctx.fillStyle = '#FFFFFF';
  roundRect(ctx, 70, 170, W - 140, 1000, 48);
  ctx.fill();
  ctx.shadowColor = 'transparent';

  // Photo with the gold ring.
  const cx = W / 2;
  const cy = 300;
  ctx.fillStyle = '#F2B100';
  ctx.beginPath();
  ctx.arc(cx, cy, 150, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.arc(cx, cy, 138, 0, Math.PI * 2);
  ctx.fill();
  const photo = await loadImage(card.avatar);
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, 128, 0, Math.PI * 2);
  ctx.clip();
  if (photo) {
    const s = Math.max(256 / photo.width, 256 / photo.height);
    ctx.drawImage(
      photo,
      cx - (photo.width * s) / 2,
      cy - (photo.height * s) / 2,
      photo.width * s,
      photo.height * s,
    );
  } else {
    ctx.fillStyle = '#E0F5EE';
    ctx.fillRect(cx - 128, cy - 128, 256, 256);
    ctx.fillStyle = '#008069';
    ctx.font = `800 120px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(card.name.trim().charAt(0), cx, cy + 6);
    ctx.textBaseline = 'alphabetic';
  }
  ctx.restore();

  ctx.direction = 'rtl';
  ctx.textAlign = 'center';
  const line = (text: string, y: number, font: string, color: string) => {
    ctx.fillStyle = color;
    ctx.font = font;
    ctx.fillText(text, cx, y, W - 220);
  };
  line(card.name, 545, `800 72px ${FONT}`, '#0F0F0F');
  if (card.governorate) line(card.governorate, 605, `500 38px ${FONT}`, '#606060');

  const badge = badgeOf(card.badge);
  let y = 660;
  if (badge) {
    const text = `${badge.emoji}  ${t(`badges.${badge.key}`)}`;
    ctx.font = `700 36px ${FONT}`;
    const w = ctx.measureText(text).width + 60;
    ctx.fillStyle = badge.bg;
    roundRect(ctx, cx - w / 2, y - 6, w, 64, 32);
    ctx.fill();
    line(text, y + 39, `700 36px ${FONT}`, badge.fg);
    y += 90;
  } else y += 20;

  // Stats, in the same boxed row as the profile.
  const stats = [
    { v: card.followers_count, l: t('member.stats.followers') },
    { v: card.posts_count, l: t('member.stats.posts') },
    { v: card.tree_count ?? 0, l: t('member.stats.tree') },
  ];
  const bx = 130;
  const bw = W - 260;
  ctx.strokeStyle = '#E5E5E5';
  ctx.lineWidth = 3;
  roundRect(ctx, bx, y, bw, 180, 28);
  ctx.stroke();
  stats.forEach((s, i) => {
    // RTL: the first stat sits on the right.
    const colX = bx + bw - (bw / 3) * (i + 0.5);
    if (i > 0) {
      ctx.beginPath();
      ctx.moveTo(bx + bw - (bw / 3) * i, y + 30);
      ctx.lineTo(bx + bw - (bw / 3) * i, y + 150);
      ctx.stroke();
    }
    ctx.fillStyle = '#008069';
    ctx.font = `800 64px ${FONT}`;
    ctx.fillText(formatCount(s.v), colX, y + 92);
    ctx.fillStyle = '#606060';
    ctx.font = `500 32px ${FONT}`;
    ctx.fillText(s.l, colX, y + 145);
  });
  y += 250;

  // «تابعني» pill.
  ctx.fillStyle = '#008069';
  roundRect(ctx, cx - 230, y, 460, 100, 50);
  ctx.fill();
  line(t('follows.share.followMe'), y + 66, `800 44px ${FONT}`, '#FFFFFF');

  line(t('follows.share.footer'), 1250, `600 36px ${FONT}`, '#606060');
  line(t('app.name'), 1305, `800 42px ${FONT}`, '#075E54');

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('png-failed'));
    }, 'image/png');
  });
}

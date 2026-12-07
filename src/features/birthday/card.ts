import type { TFunction } from 'i18next';

const W = 1080;
const H = 1350;
const FONT =
  '-apple-system, "SF Arabic", "Segoe UI", Roboto, "Noto Sans Arabic", Arial, sans-serif';

export interface CardData {
  name: string;
  avatar: string;
  totalDays: number;
  streak: number;
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    if (!src) {
      resolve(null);
      return;
    }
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

/** The 1080×1350 birthday card: photo, name, the days of commitment and the app's name. */
export async function renderBirthdayCard(t: TFunction, data: CardData): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('canvas-unavailable');

  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#008069');
  bg.addColorStop(1, '#075E54');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);
  // A few soft gold circles, like balloons.
  ctx.fillStyle = 'rgba(242,177,0,0.22)';
  for (const [x, y, r] of [
    [140, 160, 120],
    [940, 240, 90],
    [880, 1120, 140],
    [180, 1180, 80],
  ] as const) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.direction = 'rtl';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#F2B100';
  ctx.font = `800 96px ${FONT}`;
  ctx.fillText(t('birthday.card.title'), W / 2, 230, W - 120);

  const photo = await loadImage(data.avatar);
  const cx = W / 2;
  const cy = 520;
  const r = 190;
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.arc(cx, cy, r + 14, 0, Math.PI * 2);
  ctx.fill();
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.clip();
  if (photo) {
    ctx.drawImage(photo, cx - r, cy - r, r * 2, r * 2);
  } else {
    ctx.fillStyle = '#E4E8EA';
    ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
    ctx.fillStyle = '#075E54';
    ctx.font = `800 160px ${FONT}`;
    ctx.fillText(data.name.trim().charAt(0) || '★', cx, cy + 56);
  }
  ctx.restore();

  ctx.fillStyle = '#FFFFFF';
  ctx.font = `800 76px ${FONT}`;
  ctx.fillText(data.name, W / 2, 820, W - 160);
  ctx.font = `500 44px ${FONT}`;
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.fillText(t('birthday.card.days', { days: data.totalDays }), W / 2, 920, W - 160);
  if (data.streak > 1)
    ctx.fillText(t('birthday.card.streak', { days: data.streak }), W / 2, 990, W - 160);
  ctx.fillStyle = '#F2B100';
  ctx.font = `700 40px ${FONT}`;
  ctx.fillText(t('birthday.card.footer'), W / 2, 1170, W - 160);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `800 52px ${FONT}`;
  ctx.fillText(t('app.name'), W / 2, 1250);

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('png-failed'));
    }, 'image/png');
  });
}

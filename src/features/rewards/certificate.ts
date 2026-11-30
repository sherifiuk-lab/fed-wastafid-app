import type { TFunction } from 'i18next';
import type { Prize } from '@/api/draws';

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

/** Draws the 1080×1350 winner card (HANDOFF §3.5) and returns it as a PNG blob. */
export async function renderCertificate(
  t: TFunction,
  prize: Prize,
  dateText: string,
): Promise<Blob> {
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
  ctx.fillStyle = 'rgba(242,177,0,0.2)';
  ctx.beginPath();
  ctx.arc(W * 0.12, 140, 300, 0, Math.PI * 2);
  ctx.fill();

  ctx.direction = 'rtl';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#F2B100';
  ctx.font = `800 92px ${FONT}`;
  ctx.fillText(t('rewards.prize.card.congrats'), W / 2, 200);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `600 44px ${FONT}`;
  ctx.fillText(t('rewards.prize.card.heading'), W / 2, 272);

  ctx.fillStyle = '#FFFFFF';
  roundRect(ctx, 70, 330, W - 140, 760, 44);
  ctx.fill();

  const line = (text: string, y: number, font: string, color: string) => {
    ctx.fillStyle = color;
    ctx.font = font;
    ctx.fillText(text, W / 2, y, W - 200);
  };
  line(t('rewards.prize.card.winner'), 420, `500 38px ${FONT}`, '#606060');
  line(prize.name, 500, `800 66px ${FONT}`, '#0F0F0F');
  line(t('rewards.prize.card.prize'), 600, `500 38px ${FONT}`, '#606060');
  line(prize.title, 675, `800 58px ${FONT}`, '#075E54');
  if (prize.sponsor)
    line(
      t('rewards.prize.card.sponsor', { name: prize.sponsor }),
      740,
      `500 36px ${FONT}`,
      '#606060',
    );
  if (prize.code) {
    ctx.fillStyle = '#FFF3CC';
    roundRect(ctx, 150, 800, W - 300, 140, 28);
    ctx.fill();
    ctx.direction = 'ltr';
    line(prize.code, 893, `700 58px ui-monospace, Menlo, monospace`, '#6B4A00');
    ctx.direction = 'rtl';
  }
  line(dateText, 1030, `500 32px ${FONT}`, '#606060');
  line(t('rewards.prize.card.footer'), 1200, `600 34px ${FONT}`, 'rgba(255,255,255,0.9)');
  line(t('app.name'), 1270, `700 40px ${FONT}`, '#FFFFFF');

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('png-failed'));
    }, 'image/png');
  });
}

/** Shares the PNG where the system supports files, otherwise downloads it. */
export async function shareOrDownload(
  blob: Blob,
  fileName: string,
): Promise<'shared' | 'downloaded'> {
  const file = new File([blob], fileName, { type: 'image/png' });
  if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return 'shared';
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return 'shared';
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.append(a);
  a.click();
  a.remove();
  window.setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 4000);
  return 'downloaded';
}

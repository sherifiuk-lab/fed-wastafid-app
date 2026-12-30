import { HUB_LABELS } from '@/features/rewards/Wheel';
import { labelTransform, slicePath, type Segment } from '@/lib/wheel';

/**
 * The draw in the saved broadcast: the wheel, the countdown and the winners painted on a canvas,
 * with the host in the middle of the wheel. A recorder takes a camera, not a screen.
 */
export interface Scene {
  title: string;
  /** The countdown, or how many have joined. */
  line: string;
  winners: string[];
  segments: readonly Segment[];
  winnerIndex: number | null;
  /** The turning part of the wheel on the page: the film copies its angle, frame by frame. */
  wheel: Element | null;
  /** Where it stopped, in degrees: the page takes the wheel away to show the winner. */
  rotation: number;
}

const W = 720;
const H = 1280;
const FPS = 20;
const R = 148;
const SCALE = 2.1;
const WHEEL_Y = 590;

/** The wheel as it is before turning; painted again only when it changes. */
function paintWheel(segments: readonly Segment[], winner: number | null, font: string) {
  const c = document.createElement('canvas');
  c.width = c.height = 300 * SCALE;
  const g = c.getContext('2d');
  if (!g) return c;
  const n = segments.length;
  g.scale(SCALE, SCALE);
  g.translate(150, 150);
  g.fillStyle = '#fff';
  g.beginPath();
  g.arc(0, 0, 149, 0, Math.PI * 2);
  g.fill();
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.direction = 'rtl';
  g.font = `700 ${String(n > 28 ? 7.5 : n > 16 ? 10 : 12.5)}px ${font}`;
  segments.forEach((s, i) => {
    g.globalAlpha = winner === null || winner === i ? 1 : 0.55;
    g.fillStyle = s.color;
    g.fill(new Path2D(slicePath(i, n, R)));
    if (n > 40) return;
    const { angle, x } = labelTransform(i, n, R, HUB_LABELS);
    g.save();
    g.rotate((angle * Math.PI) / 180);
    g.fillStyle = s.textColor;
    g.fillText(s.label, x, 0);
    g.restore();
  });
  return c;
}

/** How far the page's wheel has turned at this moment, in the middle of its animation too. */
function angleOf(wheel: Element | null): number {
  const m = wheel && /matrix\(([^,]+),([^,]+)/.exec(getComputedStyle(wheel).transform);
  return m ? Math.atan2(Number(m[2]), Number(m[1])) : 0;
}

function paint(g: CanvasRenderingContext2D, s: Scene, disc: CanvasImageSource, font: string) {
  g.globalAlpha = 1;
  g.fillStyle = '#06302a';
  g.fillRect(0, 0, W, H);
  g.fillStyle = '#fff';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.direction = 'rtl';
  g.font = `800 40px ${font}`;
  g.fillText(`🎁 ${s.title}`, W / 2, 90, W - 60);
  g.font = `800 ${/^\d+:\d+$/.test(s.line) ? '84' : '44'}px ${font}`;
  g.fillText(s.line, W / 2, 185, W - 60);
  const size = 300 * SCALE;
  g.save();
  g.translate(W / 2, WHEEL_Y);
  g.rotate(s.wheel ? angleOf(s.wheel) : (s.rotation * Math.PI) / 180);
  g.drawImage(disc, -size / 2, -size / 2);
  g.restore();
  // The pointer, over the slice that wins.
  const top = WHEEL_Y - size / 2;
  g.beginPath();
  g.moveTo(W / 2 - 26, top - 14);
  g.lineTo(W / 2 + 26, top - 14);
  g.lineTo(W / 2, top + 32);
  g.closePath();
  g.fillStyle = '#0f0f0f';
  g.fill();
  g.strokeStyle = '#fff';
  g.lineWidth = 5;
  g.stroke();
  g.font = `800 38px ${font}`;
  s.winners.slice(0, 5).forEach((name, i) => {
    const y = 965 + i * 62;
    const w = Math.min(W - 230, g.measureText(name).width + 56);
    g.fillStyle = '#fff';
    g.beginPath();
    g.rect(W / 2 - w / 2, y - 27, w, 54);
    g.fill();
    g.fillStyle = '#000';
    g.fillText(name, W / 2, y, w - 30);
  });
}

/** The camera, cut to a circle in the middle of the wheel. */
function paintHost(g: CanvasRenderingContext2D, v: HTMLVideoElement) {
  const r = 300 * SCALE * 0.16;
  const k = (2 * r) / Math.min(v.videoWidth, v.videoHeight);
  g.save();
  g.beginPath();
  g.arc(W / 2, WHEEL_Y, r, 0, Math.PI * 2);
  g.fillStyle = '#fff';
  g.fill();
  if (Number.isFinite(k)) {
    g.beginPath();
    g.arc(W / 2, WHEEL_Y, r - 7, 0, Math.PI * 2);
    g.clip();
    const [w, h] = [v.videoWidth * k, v.videoHeight * k];
    g.drawImage(v, W / 2 - w / 2, WHEEL_Y - h / 2, w, h);
  }
  g.restore();
}

export interface Film {
  picture: MediaStreamTrack;
  stop: () => void;
}

/** null where a canvas can't be recorded: the camera goes on being recorded instead. */
export function filmDraw(scene: () => Scene | null, host: () => HTMLVideoElement | null) {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const g = canvas.getContext('2d');
  if (!g || !('captureStream' in canvas)) return null;
  const font = getComputedStyle(document.body).fontFamily;
  let of: { segments: readonly Segment[]; winner: number | null } | null = null;
  let disc: HTMLCanvasElement | null = null;
  const frame = () => {
    const s = scene();
    if (!s) return;
    if (!disc || of?.segments !== s.segments || of.winner !== s.winnerIndex) {
      disc = paintWheel(s.segments, s.winnerIndex, font);
      of = { segments: s.segments, winner: s.winnerIndex };
    }
    paint(g, s, disc, font);
    const v = host();
    if (v) paintHost(g, v);
  };
  frame();
  const timer = setInterval(frame, 1000 / FPS);
  const picture = canvas.captureStream(FPS).getVideoTracks()[0];
  if (!picture) {
    clearInterval(timer);
    return null;
  }
  const film: Film = {
    picture,
    stop: () => {
      clearInterval(timer);
      picture.stop();
    },
  };
  return film;
}

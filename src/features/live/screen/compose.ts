import { pixelsOf, type Area } from './area';
import { bubbleBox, type Bubble } from './bubble';
import { onCanvas, type Cut } from './crop';
import { canMakeFrames, frameSink, readFrames } from './frames';

/** The host's camera, for the corner of the screen they share. */
export interface Face {
  track: MediaStreamTrack;
  /** Plays the same track. */
  video: HTMLVideoElement;
  /** Asked for every picture, so a drag is seen at once. */
  bubble: () => Bubble;
}

/** What goes out is no longer than this: painting more would be for nothing. */
const LONGEST = 1280;
/** A camera silent for this long was taken by the system: better no face than a frozen one. */
const FROZEN_MS = 3000;
/** With the camera quiet, the screen keeps the pace (ms). */
const PACE_MS = 60;

interface Picture {
  image: CanvasImageSource;
  width: number;
  height: number;
}
type Board = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

const still = (v: HTMLVideoElement): Picture | null =>
  v.videoWidth ? { image: v, width: v.videoWidth, height: v.videoHeight } : null;
const shot = (f: VideoFrame): Picture => ({
  image: f,
  width: f.displayWidth,
  height: f.displayHeight,
});

function outline(g: Board, b: Bubble, x: number, y: number, side: number) {
  g.beginPath();
  if (b.shape === 'circle') g.arc(x + side / 2, y + side / 2, side / 2, 0, Math.PI * 2);
  else if ('roundRect' in g) g.roundRect(x, y, side, side, side * 0.16);
  else (g as Board).rect(x, y, side, side);
}

/** The screen (or its chosen part), and the face inside a white ring over it. */
function paint(
  canvas: HTMLCanvasElement | OffscreenCanvas,
  g: Board,
  screen: Picture,
  area: Area | null,
  face: Picture | null,
  bubble: Bubble,
) {
  const p = pixelsOf(area ?? { x: 0, y: 0, w: 1, h: 1 }, screen.width, screen.height);
  const k = Math.min(1, LONGEST / Math.max(p.width, p.height));
  const width = 2 * Math.round((p.width * k) / 2);
  const height = 2 * Math.round((p.height * k) / 2);
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;
  g.drawImage(screen.image, p.x, p.y, p.width, p.height, 0, 0, width, height);
  if (!face) return;
  const { x, y, side } = bubbleBox(bubble, width, height);
  const ring = Math.max(2, side * 0.025);
  const cut = Math.min(face.width, face.height);
  g.save();
  outline(g, bubble, x, y, side);
  g.fillStyle = '#fff';
  g.fill();
  outline(g, bubble, x + ring, y + ring, side - 2 * ring);
  g.clip();
  g.drawImage(
    face.image,
    (face.width - cut) / 2,
    (face.height - cut) / 2,
    cut,
    cut,
    x + ring,
    y + ring,
    side - 2 * ring,
    side - 2 * ring,
  );
  g.restore();
}

/** One track with both. null where the browser can't: the screen goes on alone. */
export function composeTrack(
  track: MediaStreamTrack,
  screen: HTMLVideoElement,
  area: Area | null,
  face: Face,
): Cut | null {
  const sink = canMakeFrames() && typeof OffscreenCanvas !== 'undefined' ? frameSink() : null;
  if (!sink)
    return onCanvas((canvas, g) => {
      const s = still(screen);
      if (s) paint(canvas, g, s, area, still(face.video), face.bubble());
    });
  const canvas = new OffscreenCanvas(2, 2);
  const g = canvas.getContext('2d');
  let shown: VideoFrame | null = null;
  let seen: VideoFrame | null = null;
  let seenAt = 0;
  let drawnAt = 0;
  const draw = () => {
    // A screen where nothing moves has sent no picture yet: its player has one.
    const s = shown ? shot(shown) : still(screen);
    if (!s || !g) return;
    const now = performance.now();
    drawnAt = now;
    const f = seen && now - seenAt < FROZEN_MS ? shot(seen) : null;
    paint(canvas, g, s, area, f, face.bubble());
    sink.show(new VideoFrame(canvas, { timestamp: Math.round(now * 1000) }));
  };
  const quiet = [
    readFrames(track, (frame) => {
      shown?.close();
      shown = frame;
      if (performance.now() - drawnAt > PACE_MS) draw();
    }),
    readFrames(face.track, (frame) => {
      seen?.close();
      seen = frame;
      seenAt = performance.now();
      draw();
    }),
  ];
  return {
    track: sink.track,
    stop: () => {
      for (const q of quiet) q?.();
      shown?.close();
      seen?.close();
      shown = seen = null;
      sink.stop();
    },
  };
}

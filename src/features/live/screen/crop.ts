import { pixelsOf, type Area } from './area';
import { canMakeFrames, frameSink, readFrames } from './frames';

const FPS = 24;

export interface Cut {
  track: MediaStreamTrack;
  stop: () => void;
}

/** A timer that keeps its pace in a page behind another window: only workers have one. */
function ticker(each: () => void): () => void {
  const url = URL.createObjectURL(
    new Blob([`setInterval(()=>postMessage(0),${String(1000 / FPS)})`], {
      type: 'text/javascript',
    }),
  );
  const worker = new Worker(url);
  worker.onmessage = each;
  return () => {
    worker.terminate();
    URL.revokeObjectURL(url);
  };
}

/** Firefox and Safari: the picture is painted on a canvas, again and again. */
export function onCanvas(
  paint: (canvas: HTMLCanvasElement, g: CanvasRenderingContext2D) => void,
): Cut | null {
  const canvas = document.createElement('canvas');
  const g = canvas.getContext('2d');
  if (!g || !('captureStream' in canvas)) return null;
  paint(canvas, g);
  const track = canvas.captureStream(FPS).getVideoTracks()[0];
  if (!track) return null;
  const quiet = ticker(() => {
    paint(canvas, g);
  });
  return {
    track,
    stop: () => {
      quiet();
      track.stop();
    },
  };
}

const cutOnCanvas = (screen: HTMLVideoElement, area: Area) =>
  onCanvas((canvas, g) => {
    if (!screen.videoWidth) return;
    const p = pixelsOf(area, screen.videoWidth, screen.videoHeight);
    if (canvas.width !== p.width) canvas.width = p.width;
    if (canvas.height !== p.height) canvas.height = p.height;
    g.drawImage(screen, p.x, p.y, p.width, p.height, 0, 0, p.width, p.height);
  });

/**
 * A track with this part of the screen only: what is outside of it never leaves the device.
 * `screen` plays the same track; a screen where nothing moves has no new picture to start from.
 */
export function cutTrack(
  track: MediaStreamTrack,
  screen: HTMLVideoElement,
  area: Area,
): Cut | null {
  const sink = canMakeFrames() ? frameSink() : null;
  if (!sink) return cutOnCanvas(screen, area);
  let any = false;
  const show = (frame: VideoFrame) => {
    const all = frame.visibleRect;
    if (!all) {
      frame.close();
      return;
    }
    const p = pixelsOf(area, all.width, all.height);
    try {
      sink.show(
        new VideoFrame(frame, {
          visibleRect: {
            ...p,
            x: 2 * Math.ceil(all.x / 2) + p.x,
            y: 2 * Math.ceil(all.y / 2) + p.y,
          },
          displayWidth: p.width,
          displayHeight: p.height,
        }),
      );
      any = true;
    } finally {
      frame.close();
    }
  };
  const stop = readFrames(track, show);
  if (!stop) {
    sink.stop();
    return cutOnCanvas(screen, area);
  }
  const first = setTimeout(() => {
    if (!any && screen.videoWidth) show(new VideoFrame(screen, { timestamp: 0 }));
  }, 300);
  return {
    track: sink.track,
    stop: () => {
      clearTimeout(first);
      stop();
      sink.stop();
    },
  };
}

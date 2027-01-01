/**
 * Pictures going in and out of a video track one by one (Chrome, Edge and Android's WebView).
 * Unlike a canvas they keep their pace while the page is behind a game or another window.
 */
interface FrameTrack extends MediaStreamTrack {
  readonly writable: WritableStream<VideoFrame>;
}
type Reader = new (o: { track: MediaStreamTrack }) => { readable: ReadableStream<VideoFrame> };
type Maker = new (o: { kind: 'video' }) => FrameTrack;

const parts = window as unknown as {
  MediaStreamTrackProcessor?: Reader;
  MediaStreamTrackGenerator?: Maker;
};

export const canMakeFrames = () => Boolean(parts.MediaStreamTrackGenerator);

const STILL_MS = 1000;

export interface FrameSink {
  track: MediaStreamTrack;
  /** Shows this picture, and closes it when it is done with. */
  show: (frame: VideoFrame) => void;
  stop: () => void;
}

/** A track made of pictures. A screen where nothing moves is sent again: late viewers see it. */
export function frameSink(): FrameSink | null {
  if (!parts.MediaStreamTrackGenerator) return null;
  const track = new parts.MediaStreamTrackGenerator({ kind: 'video' });
  const writer = track.writable.getWriter();
  let last: VideoFrame | null = null;
  let at = 0;
  let on = true;
  const write = (frame: VideoFrame) => {
    writer.write(frame).catch(() => {
      frame.close();
    });
  };
  const timer = setInterval(() => {
    const passed = performance.now() - at;
    if (!last || passed < STILL_MS) return;
    write(new VideoFrame(last, { timestamp: last.timestamp + Math.round(passed * 1000) }));
  }, STILL_MS);
  return {
    track,
    show: (frame) => {
      if (!on) {
        frame.close();
        return;
      }
      last?.close();
      last = frame.clone();
      at = performance.now();
      write(frame);
    },
    stop: () => {
      on = false;
      clearInterval(timer);
      last?.close();
      last = null;
      track.stop();
    },
  };
}

/** Every picture of this track, until `stop`; null where the browser can't. */
export function readFrames(track: MediaStreamTrack, each: (frame: VideoFrame) => void) {
  if (!parts.MediaStreamTrackProcessor) return null;
  const reader = new parts.MediaStreamTrackProcessor({ track }).readable.getReader();
  const next = async (): Promise<void> => {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) return;
      each(value);
    }
  };
  void next().catch(() => undefined);
  return () => {
    void reader.cancel().catch(() => undefined);
  };
}

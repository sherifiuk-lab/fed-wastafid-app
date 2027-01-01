import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import type { Desk } from './desk';
import { canMakeFrames, frameSink } from './frames';

/**
 * The Android app's own screen sharing (ScreenPlugin.java): a phone's browser can't do it. The
 * app sends the screen as H.264 and the sound of games and apps as plain samples; here they
 * become tracks like the ones of a computer's browser.
 */
export interface ScreenFrame {
  /** Base64, Annex B. */
  data: string;
  key: boolean;
  /** Microseconds. */
  ts: number;
  /** With the first picture, and again when the phone is turned: a new size. */
  codec?: string;
}

interface ScreenShare {
  start: (o: { title: string; text: string; stop: string }) => Promise<{ sound: boolean }>;
  stop: () => Promise<void>;
  /** Asks for a whole picture: some were lost. */
  refresh: () => Promise<void>;
  addListener: ((event: 'frame', fn: (f: ScreenFrame) => void) => Promise<PluginListenerHandle>) &
    ((event: 'sound', fn: (s: { data: string }) => void) => Promise<PluginListenerHandle>) &
    ((event: 'stopped', fn: () => void) => Promise<PluginListenerHandle>);
}

const NAME = 'ScreenShare';
const RATE = 48_000;
let plugin: ScreenShare | null = null;

export const phoneCanShare = () =>
  Capacitor.isPluginAvailable(NAME) && typeof VideoDecoder !== 'undefined' && canMakeFrames();

const bytesOf = (base64: string) => Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));

/** More waiting than this (half a second): better to skip than to fall behind. */
const QUEUE = 12;

/** Turns the app's pictures into frames. */
export function createDecoder(show: (f: VideoFrame) => void, lost: () => void) {
  let decoder: VideoDecoder | null = null;
  let codec = '';
  let waiting = true;
  const lose = () => {
    if (!waiting) lost();
    waiting = true;
  };
  const open = () => {
    if (decoder && decoder.state !== 'closed') decoder.close();
    decoder = new VideoDecoder({ output: show, error: lose });
    decoder.configure({ codec, optimizeForLatency: true });
  };
  return {
    add: (f: ScreenFrame) => {
      if (f.codec) {
        codec = f.codec;
        open();
      }
      if (!codec || (waiting && !f.key)) return;
      if (!decoder || decoder.state === 'closed') open();
      if (!decoder) return;
      if (decoder.decodeQueueSize > QUEUE) {
        lose();
        return;
      }
      waiting = false;
      decoder.decode(
        new EncodedVideoChunk({
          type: f.key ? 'key' : 'delta',
          timestamp: f.ts,
          data: bytesOf(f.data),
        }),
      );
    },
    close: () => {
      if (decoder && decoder.state !== 'closed') decoder.close();
    },
  };
}

/** Plays 16-bit samples one piece after the other, a moment late so that no gap is heard. */
export function createSpeaker(ctx: AudioContext, to: AudioNode) {
  let next = 0;
  return (data: string) => {
    const bytes = bytesOf(data);
    const view = new DataView(bytes.buffer);
    const n = Math.floor(bytes.length / 2);
    if (!n || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    // Too far behind (the phone was busy): catch up.
    if (next - now > 0.5) return;
    const buffer = ctx.createBuffer(1, n, RATE);
    const samples = buffer.getChannelData(0);
    for (let i = 0; i < n; i++) samples[i] = view.getInt16(i * 2, true) / 32768;
    const node = ctx.createBufferSource();
    node.buffer = buffer;
    node.connect(to);
    if (next < now) next = now + 0.08;
    node.start(next);
    next += n / RATE;
  };
}

export interface RawScreen {
  track: MediaStreamTrack;
  /** The sound of the device comes with it. */
  sound: boolean;
  stop: () => void;
}

/** Asks Android for the screen; `onEnd`: stopped from the notifications or by the system. */
export async function openPhoneScreen(
  words: { title: string; text: string; stop: string },
  desk: Desk,
  onEnd: () => void,
): Promise<RawScreen> {
  plugin ??= registerPlugin<ScreenShare>(NAME);
  const app = plugin;
  const sink = frameSink();
  if (!sink) throw new Error('no frames');
  const decoder = createDecoder(sink.show, () => void app.refresh().catch(() => undefined));
  const speak = createSpeaker(desk.ctx, desk.device);
  const handles: PluginListenerHandle[] = [];
  const clean = () => {
    for (const h of handles) void h.remove();
    decoder.close();
    sink.stop();
  };
  try {
    handles.push(
      await app.addListener('frame', decoder.add),
      await app.addListener('sound', (s) => {
        speak(s.data);
      }),
      await app.addListener('stopped', onEnd),
    );
    const { sound } = await app.start(words);
    return {
      track: sink.track,
      sound,
      stop: () => {
        clean();
        void app.stop().catch(() => undefined);
      },
    };
  } catch (e) {
    clean();
    throw e;
  }
}

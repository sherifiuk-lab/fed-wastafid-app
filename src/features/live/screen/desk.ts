/** The two sounds of a shared screen on one track, each with its own volume. */
export interface Levels {
  /** 0 to 1. */
  device: number;
  mic: number;
  deviceOn: boolean;
  micOn: boolean;
}

export const LEVELS: Levels = { device: 1, mic: 1, deviceOn: true, micOn: true };

export interface Desk {
  ctx: AudioContext;
  track: MediaStreamTrack;
  plug: (which: 'device' | 'mic', sound: MediaStream | null) => void;
  /** Where sound that is made here (the Android app's) goes in. */
  device: AudioNode;
  set: (levels: Levels) => void;
  close: () => void;
}

/** Call it from a tap: browsers start sound work only then. */
export function createDesk(): Desk {
  const ctx = new AudioContext({ sampleRate: 48_000 });
  const out = ctx.createMediaStreamDestination();
  const gains = { device: ctx.createGain(), mic: ctx.createGain() };
  gains.device.connect(out);
  gains.mic.connect(out);
  const plugged: { device: AudioNode | null; mic: AudioNode | null } = { device: null, mic: null };
  // A phone call pauses it; without this the rest of the broadcast would be silent.
  const wake = () => {
    if (ctx.state !== 'running' && ctx.state !== 'closed') void ctx.resume().catch(() => undefined);
  };
  ctx.addEventListener('statechange', wake);
  wake();
  const [track] = out.stream.getAudioTracks();
  if (!track) throw new Error('no sound');
  return {
    ctx,
    track,
    device: gains.device,
    plug: (which, sound) => {
      plugged[which]?.disconnect();
      plugged[which] = null;
      if (!sound?.getAudioTracks().length) return;
      const node = ctx.createMediaStreamSource(new MediaStream(sound.getAudioTracks()));
      node.connect(gains[which]);
      plugged[which] = node;
    },
    set: (l) => {
      // Not at once: a jump is heard as a click.
      gains.device.gain.setTargetAtTime(l.deviceOn ? l.device : 0, ctx.currentTime, 0.02);
      gains.mic.gain.setTargetAtTime(l.micOn ? l.mic : 0, ctx.currentTime, 0.02);
    },
    close: () => {
      ctx.removeEventListener('statechange', wake);
      track.stop();
      void ctx.close().catch(() => undefined);
    },
  };
}

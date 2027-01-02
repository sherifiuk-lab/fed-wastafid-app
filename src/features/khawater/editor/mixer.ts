/**
 * The editor's loudspeaker: the video's own sound and the added one, each at its own volume, heard as
 * they will be in the finished video. (An iPhone ignores `video.volume`, so both go through Web Audio.)
 */
export interface Mixer {
  setSound: (file: ArrayBuffer | null) => Promise<void>;
  setVolumes: (video: number, sound: number) => void;
  /** The added sound, from this many seconds into the part. */
  play: (at: number) => void;
  pause: () => void;
  close: () => void;
}

/** Call from a tap: a phone starts sound only then. */
export function createMixer(video: HTMLVideoElement): Mixer {
  const ctx = new AudioContext();
  const videoGain = ctx.createGain();
  const soundGain = ctx.createGain();
  ctx.createMediaElementSource(video).connect(videoGain).connect(ctx.destination);
  soundGain.connect(ctx.destination);
  let buffer: AudioBuffer | null = null;
  let node: AudioBufferSourceNode | null = null;
  void ctx.resume();
  const pause = () => {
    node?.stop();
    node = null;
  };
  return {
    setSound: async (file) => {
      pause();
      buffer = null;
      if (file) buffer = await ctx.decodeAudioData(file.slice(0));
    },
    setVolumes: (v, s) => {
      videoGain.gain.value = v;
      soundGain.gain.value = s;
    },
    play: (at) => {
      pause();
      void ctx.resume();
      if (!buffer) return;
      node = ctx.createBufferSource();
      node.buffer = buffer;
      node.loop = true;
      node.connect(soundGain);
      node.start(0, Math.max(0, at) % buffer.duration);
    },
    pause,
    close: () => {
      pause();
      void ctx.close();
    },
  };
}

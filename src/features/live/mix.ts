/**
 * The sound of the saved broadcast: the host's microphone and everybody who talks with them, on
 * one track (a recorder takes one). Only for the recording: nothing here is sent or played.
 */
export interface Mix {
  /**
   * This picture (the camera's own when there is none) with the mixed sound; the camera's sound
   * alone when mixing is not possible.
   */
  record: (camera: MediaStream, picture?: MediaStreamTrack) => MediaStream;
  /** Somebody's voice came (or came back after a cut); null: it went. */
  voice: (member: string, sound: MediaStream | null) => void;
  close: () => void;
}

/** Call it from a tap: phones start sound work only then. */
export function createMix(): Mix {
  let ctx: AudioContext | null = null;
  let out: MediaStreamAudioDestinationNode | null = null;
  try {
    ctx = new AudioContext();
    out = ctx.createMediaStreamDestination();
  } catch {
    // An old browser: the host's own sound is still recorded.
  }
  // A phone call pauses it; without this the rest of the recording would be silent.
  const wake = () => {
    if (ctx && ctx.state !== 'running' && ctx.state !== 'closed')
      void ctx.resume().catch(() => undefined);
  };
  ctx?.addEventListener('statechange', wake);
  wake();
  let host: AudioNode | null = null;
  const guests = new Map<string, AudioNode>();
  const join = (sound: MediaStream): AudioNode | null => {
    if (!ctx || !out || !sound.getAudioTracks().length) return null;
    const node = ctx.createMediaStreamSource(sound);
    node.connect(out);
    return node;
  };
  return {
    record: (camera, picture) => {
      const video = picture ? [picture] : camera.getVideoTracks();
      if (!ctx || !out || ctx.state !== 'running')
        return new MediaStream([...video, ...camera.getAudioTracks()]);
      host?.disconnect();
      host = join(camera);
      return new MediaStream([...video, ...out.stream.getAudioTracks()]);
    },
    voice: (member, sound) => {
      guests.get(member)?.disconnect();
      guests.delete(member);
      const node = sound && join(sound);
      if (node) guests.set(member, node);
    },
    close: () => {
      ctx?.removeEventListener('statechange', wake);
      void ctx?.close().catch(() => undefined);
      ctx = null;
    },
  };
}

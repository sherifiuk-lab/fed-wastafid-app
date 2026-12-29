import { liveCall } from '@/api/live';

/**
 * The WebRTC side of «البث المباشر»: one connection up for the host, one down per viewer,
 * both to Cloudflare's servers (functions/api/live), never phone to phone.
 */

/** About 1 Mbps with the sound: clear on a phone, and what the monthly allowance is counted on. */
const VIDEO_BPS = 900_000;
const AUDIO_BPS = 48_000;
/** Enough for STUN to answer; waiting for every network path can take much longer. */
const GATHER_MS = 1500;

const newConnection = () =>
  new RTCPeerConnection({
    iceServers: [{ urls: 'stun:stun.cloudflare.com:3478' }],
    bundlePolicy: 'max-bundle',
  });

function gathered(pc: RTCPeerConnection): Promise<string> {
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer);
      pc.removeEventListener('icegatheringstatechange', check);
      resolve(pc.localDescription?.sdp ?? '');
    };
    const check = () => {
      if (pc.iceGatheringState === 'complete') done();
    };
    const timer = setTimeout(done, GATHER_MS);
    pc.addEventListener('icegatheringstatechange', check);
    check();
  });
}

const text = (v: unknown) => (typeof v === 'string' ? v : '');

export async function publish(media: MediaStream, ticket: string): Promise<RTCPeerConnection> {
  const pc = newConnection();
  try {
    const sent = media.getTracks().map((track) =>
      pc.addTransceiver(track, {
        direction: 'sendonly',
        sendEncodings: [{ maxBitrate: track.kind === 'video' ? VIDEO_BPS : AUDIO_BPS }],
      }),
    );
    await pc.setLocalDescription(await pc.createOffer());
    const sdp = await gathered(pc);
    const answer = await liveCall('publish', {
      ticket,
      sdp,
      tracks: sent.map((x) => ({ mid: x.mid, kind: x.sender.track?.kind })),
    });
    await pc.setRemoteDescription({ type: 'answer', sdp: text(answer.sdp) });
    return pc;
  } catch (e) {
    pc.close();
    throw e;
  }
}

export async function watch(
  ticket: string,
  onMedia: (media: MediaStream) => void,
): Promise<RTCPeerConnection> {
  const pc = newConnection();
  const media = new MediaStream();
  pc.addEventListener('track', (e) => {
    media.addTrack(e.track);
    onMedia(media);
  });
  try {
    const offer = await liveCall('watch', { ticket });
    await pc.setRemoteDescription({ type: 'offer', sdp: text(offer.sdp) });
    await pc.setLocalDescription(await pc.createAnswer());
    await liveCall('answer', { session: offer.session, sdp: await gathered(pc) });
    return pc;
  } catch (e) {
    pc.close();
    throw e;
  }
}

/** Calls back once when the connection is lost and is not coming back by itself. */
export function onLost(pc: RTCPeerConnection, lost: () => void): void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let told = false;
  const tell = () => {
    if (told || pc.connectionState === 'closed') return;
    told = true;
    lost();
  };
  pc.addEventListener('connectionstatechange', () => {
    clearTimeout(timer);
    if (pc.connectionState === 'failed') tell();
    // A phone changing from Wi-Fi to mobile data shows «disconnected» first, often for good.
    if (pc.connectionState === 'disconnected') timer = setTimeout(tell, 5000);
  });
}

export type Facing = 'user' | 'environment';

export function openCamera(facing: Facing): Promise<MediaStream> {
  // Missing on old browsers and on pages without https.
  const devices = navigator.mediaDevices as MediaDevices | undefined;
  if (!devices) return Promise.reject(new Error('no camera api'));
  return devices.getUserMedia({
    video: {
      facingMode: facing,
      width: { ideal: 1280 },
      height: { ideal: 720 },
      frameRate: { ideal: 24, max: 30 },
    },
    audio: { echoCancellation: true, noiseSuppression: true },
  });
}

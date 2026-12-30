import type { Page } from '@playwright/test';

/** A camera and a microphone, both fake, and no questions asked. */
export const LIVE_BROWSER = {
  permissions: ['camera', 'microphone'],
  launchOptions: {
    args: [
      '--autoplay-policy=no-user-gesture-required',
      '--use-fake-device-for-media-stream',
      '--use-fake-ui-for-media-stream',
    ],
  },
};

/** Real WebRTC against a second peer in the same page, which plays the part of Cloudflare. */
export async function fakeSfu(page: Page) {
  await page.addInitScript(() => {
    const real = window.fetch.bind(window);
    const w = window as unknown as {
      sfu: { got: string[]; spoke: string[]; peer: RTCPeerConnection | null };
    };
    w.sfu = { got: [], spoke: [], peer: null };
    const voices = new Map<string, RTCPeerConnection>();
    const gathered = async (pc: RTCPeerConnection) => {
      await new Promise<void>((r) => {
        if (pc.iceGatheringState === 'complete') r();
        pc.addEventListener('icegatheringstatechange', () => {
          if (pc.iceGatheringState === 'complete') r();
        });
        setTimeout(r, 1500);
      });
      return pc.localDescription?.sdp;
    };
    window.fetch = async (input, init) => {
      const url = input instanceof Request ? input.url : String(input);
      const action = /\/api\/live\/(\w+)/.exec(url)?.[1];
      if (!action) return real(input, init);
      const body = (init?.body ? JSON.parse(init.body as string) : {}) as {
        sdp: string;
        session: string;
      };
      const ok = (x: unknown) => new Response(JSON.stringify(x), { status: 200 });
      if (action === 'status') return ok({ ready: false, missing: ['LIVE_APP_SECRET'] });
      if (action === 'publish') {
        const pc = new RTCPeerConnection();
        w.sfu.peer = pc;
        pc.addEventListener('track', (e) => {
          w.sfu.got.push(e.track.kind);
        });
        await pc.setRemoteDescription({ type: 'offer', sdp: body.sdp });
        await pc.setLocalDescription(await pc.createAnswer());
        return ok({ sdp: await gathered(pc) });
      }
      if (action === 'watch') {
        const pc = new RTCPeerConnection();
        w.sfu.peer = pc;
        const media = await navigator.mediaDevices.getUserMedia({ audio: true, video: true });
        for (const track of media.getTracks()) pc.addTransceiver(track, { direction: 'sendonly' });
        await pc.setLocalDescription(await pc.createOffer());
        return ok({ sdp: await gathered(pc), session: 's.sig' });
      }
      if (action === 'speak') {
        const pc = new RTCPeerConnection();
        pc.addEventListener('track', (e) => {
          w.sfu.spoke.push(e.track.kind);
        });
        await pc.setRemoteDescription({ type: 'offer', sdp: body.sdp });
        await pc.setLocalDescription(await pc.createAnswer());
        return ok({ sdp: await gathered(pc) });
      }
      if (action === 'hear') {
        const pc = new RTCPeerConnection();
        const media = await navigator.mediaDevices.getUserMedia({ audio: true });
        for (const track of media.getTracks()) pc.addTransceiver(track, { direction: 'sendonly' });
        await pc.setLocalDescription(await pc.createOffer());
        const session = `voice-${String(voices.size)}`;
        voices.set(session, pc);
        return ok({ sdp: await gathered(pc), session });
      }
      if (action === 'answer') {
        await (voices.get(body.session) ?? w.sfu.peer)?.setRemoteDescription({
          type: 'answer',
          sdp: body.sdp,
        });
        return ok({ ok: true });
      }
      return ok({});
    };
  });
}

import { Capacitor } from '@capacitor/core';
import { openMic } from '../rtc';
import type { Area } from './area';
import { cutTrack, type Cut } from './crop';
import { createDesk, LEVELS, type Levels } from './desk';
import { openPhoneScreen, phoneCanShare, type RawScreen } from './phoneScreen';

/**
 * «شاشة الجهاز»: a screen, a window, a tab or a game instead of the camera. What comes out is a
 * stream with one picture and one sound, like the camera's, so the rest of the broadcast (the
 * draw, the coupons, the recording, the check) doesn't know the difference.
 */

/** `app`: a phone's browser, which can't; `update`: an app version from before this. */
export type ScreenSupport = 'yes' | 'app' | 'ios' | 'update';

export function screenSupport(): ScreenSupport {
  if (phoneCanShare()) return 'yes';
  if (/iPhone|iPad|iPod/.test(navigator.userAgent)) return 'ios';
  if (Capacitor.isNativePlatform()) return 'update';
  // Chrome on Android has the function, and it always refuses.
  if (/Android/.test(navigator.userAgent)) return 'app';
  const devices = navigator.mediaDevices as Partial<MediaDevices> | undefined;
  return devices?.getDisplayMedia ? 'yes' : 'app';
}

/** What Chrome knows and TypeScript doesn't yet. */
interface Options extends DisplayMediaStreamOptions {
  systemAudio: 'include';
  windowAudio: 'system';
  surfaceSwitching: 'include';
  selfBrowserSurface: 'exclude';
}

async function openBrowserScreen(onEnd: () => void): Promise<RawScreen & { media: MediaStream }> {
  const options: Options = {
    video: { width: { max: 1920 }, height: { max: 1080 }, frameRate: { ideal: 24, max: 30 } },
    // The game as it is: the tools that clean a voice spoil music. And not the guests of this
    // page, whose voices go to the viewers by themselves.
    audio: {
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
      restrictOwnAudio: true,
    } as MediaTrackConstraints,
    systemAudio: 'include',
    windowAudio: 'system',
    surfaceSwitching: 'include',
    selfBrowserSurface: 'exclude',
  };
  const media = await navigator.mediaDevices.getDisplayMedia(options);
  const [track] = media.getVideoTracks();
  if (!track) throw new Error('no screen');
  // A game first: smooth matters more than every letter.
  track.contentHint = 'motion';
  track.addEventListener('ended', onEnd);
  return {
    media,
    track,
    sound: media.getAudioTracks().length > 0,
    stop: () => {
      track.removeEventListener('ended', onEnd);
      media.getTracks().forEach((x) => {
        x.stop();
      });
    },
  };
}

export interface SharedScreen {
  /** What goes out. */
  media: () => MediaStream;
  /** The whole screen, for choosing a part of it. */
  whole: MediaStream;
  /** The sound of the device came with the picture. */
  sound: boolean;
  area: () => Area | null;
  /** This part only (null: all of it); the new stream to send. */
  setArea: (area: Area | null) => MediaStream;
  levels: () => Levels;
  /** Opens the microphone the first time it is wanted; false: refused. */
  setLevels: (levels: Levels) => Promise<boolean>;
  stop: () => void;
}

/** Call it from a tap. Throws when the host closes the question without choosing. */
export async function openScreen(
  words: { title: string; text: string; stop: string },
  levels: Levels,
  onEnd: () => void,
): Promise<SharedScreen> {
  const desk = createDesk();
  const own: { mic: MediaStream | null; cut: Cut | null; on: boolean } = {
    mic: null,
    cut: null,
    on: true,
  };
  const hasMic = () => own.mic !== null;
  let now = levels;
  const closeMic = () => {
    own.mic?.getTracks().forEach((x) => {
      x.stop();
    });
    own.mic = null;
  };
  const setLevels = async (next: Levels): Promise<boolean> => {
    now = next;
    desk.set(next);
    if (!next.micOn || own.mic) return true;
    try {
      const mic = await openMic();
      // Closed, or asked for twice, while the question was open.
      if (!own.on || hasMic()) {
        mic.getTracks().forEach((x) => {
          x.stop();
        });
        return true;
      }
      own.mic = mic;
      desk.plug('mic', mic);
      return true;
    } catch {
      now = { ...now, micOn: false };
      desk.set(now);
      return false;
    }
  };
  let raw: RawScreen;
  try {
    if (phoneCanShare()) {
      // First the microphone: Android gives the sound of games only with its permission.
      await setLevels(levels);
      raw = await openPhoneScreen(words, desk, onEnd);
    } else {
      const screen = await openBrowserScreen(onEnd);
      desk.plug('device', screen.media);
      raw = screen;
      await setLevels(levels);
    }
  } catch (e) {
    own.on = false;
    closeMic();
    desk.close();
    throw e;
  }
  const whole = new MediaStream([raw.track]);
  const screen = document.createElement('video');
  screen.muted = true;
  screen.playsInline = true;
  screen.srcObject = whole;
  void screen.play().catch(() => undefined);
  let area: Area | null = null;
  let media = new MediaStream([raw.track, desk.track]);
  return {
    media: () => media,
    whole,
    sound: raw.sound,
    area: () => area,
    setArea: (next) => {
      own.cut?.stop();
      own.cut = next && cutTrack(raw.track, screen, next);
      area = own.cut ? next : null;
      media = new MediaStream([own.cut?.track ?? raw.track, desk.track]);
      return media;
    },
    levels: () => now,
    setLevels,
    stop: () => {
      own.on = false;
      own.cut?.stop();
      raw.stop();
      closeMic();
      desk.close();
      screen.srcObject = null;
    },
  };
}

export { LEVELS };
export type { Levels };

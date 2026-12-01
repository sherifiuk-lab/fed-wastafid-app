import { create } from 'zustand';

/** Marks the ad <video> elements whose sound follows this store. */
export const AD_VIDEO_ATTR = 'data-ad-video';

interface AdSoundState {
  /** Videos start muted (browsers only autoplay muted); the first tap turns sound on. */
  muted: boolean;
  /** The member pressed the speaker button themselves: no more automatic changes. */
  chosen: boolean;
  setMuted: (muted: boolean) => void;
}

export const useAdSound = create<AdSoundState>()((set) => ({
  muted: true,
  chosen: false,
  setMuted: (muted) => {
    applyToVideos(muted);
    set({ muted, chosen: true });
  },
}));

/** Sound must change inside the tap itself for iPhone/Android to allow it. */
function applyToVideos(muted: boolean) {
  document.querySelectorAll<HTMLVideoElement>(`video[${AD_VIDEO_ATTR}]`).forEach((v) => {
    v.muted = muted;
  });
}

/**
 * Turns ad sound on with the member's first tap or key press anywhere in the app.
 * Browsers count taps, clicks and keys as permission for sound; scrolling alone does not.
 */
export function unmuteAdsOnFirstInteraction(): void {
  const events = ['click', 'touchend', 'keydown', 'pointerup'] as const;
  const unlock = () => {
    events.forEach((e) => {
      document.removeEventListener(e, unlock, true);
    });
    const { chosen, muted } = useAdSound.getState();
    if (chosen || !muted) return;
    applyToVideos(false);
    useAdSound.setState({ muted: false });
  };
  events.forEach((e) => {
    document.addEventListener(e, unlock, true);
  });
}

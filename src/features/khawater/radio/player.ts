import { create } from 'zustand';
import { STATIONS, type Station } from './stations';

export type RadioStatus = 'idle' | 'loading' | 'playing' | 'error';

const LAST_KEY = 'fw_radio_last';

const readLast = (): string | null => {
  try {
    return localStorage.getItem(LAST_KEY);
  } catch {
    return null;
  }
};

/** One audio element for the whole app: the station keeps playing between the feed tabs. */
let audio: HTMLAudioElement | null = null;

interface RadioState {
  station: Station | null;
  status: RadioStatus;
  /** The station heard last time (a different one is offered next time). */
  lastId: string | null;
  /** Shows a station without playing it. */
  choose: (s: Station) => void;
  /** Plays a station (or the chosen one). */
  play: (s?: Station) => void;
  pause: () => void;
  toggle: () => void;
}

function element(): HTMLAudioElement {
  if (audio) return audio;
  const a = new Audio();
  a.preload = 'none';
  const set = (status: RadioStatus) => {
    useRadio.setState({ status });
  };
  a.addEventListener('playing', () => {
    set('playing');
  });
  a.addEventListener('waiting', () => {
    if (!a.paused) set('loading');
  });
  a.addEventListener('pause', () => {
    if (useRadio.getState().status !== 'error') set('idle');
  });
  a.addEventListener('error', () => {
    if (a.getAttribute('src')) set('error');
  });
  audio = a;
  return a;
}

function lockScreen(s: Station) {
  if (!('mediaSession' in navigator) || typeof MediaMetadata === 'undefined') return;
  navigator.mediaSession.metadata = new MediaMetadata({ title: s.name, artist: 'فيد واستفيد' });
  navigator.mediaSession.setActionHandler('play', () => {
    useRadio.getState().play();
  });
  navigator.mediaSession.setActionHandler('pause', () => {
    useRadio.getState().pause();
  });
}

export const useRadio = create<RadioState>()((set, get) => ({
  station: null,
  status: 'idle',
  lastId: readLast(),
  choose: (s) => {
    if (get().station?.id === s.id) return;
    const a = audio;
    if (a && !a.paused) a.pause();
    set({ station: s, status: 'idle' });
  },
  play: (s) => {
    const station = s ?? get().station ?? STATIONS[0];
    if (!station) return;
    const a = element();
    if (a.getAttribute('src') !== station.url) a.src = station.url;
    set({ station, status: 'loading', lastId: station.id });
    try {
      localStorage.setItem(LAST_KEY, station.id);
    } catch {
      /* private mode */
    }
    lockScreen(station);
    a.play().catch((e: unknown) => {
      // A newer choice interrupted this one: not an error.
      if (e instanceof DOMException && e.name === 'AbortError') return;
      set({ status: 'error' });
    });
  },
  pause: () => {
    audio?.pause();
    set({ status: 'idle' });
  },
  toggle: () => {
    const { status } = get();
    if (status === 'playing' || status === 'loading') get().pause();
    else get().play();
  },
}));

/** Stops the radio and lets the stream go (leaving «خواطر»). */
export function stopRadio(): void {
  if (!audio) return;
  audio.pause();
  audio.removeAttribute('src');
  audio.load();
  useRadio.setState({ status: 'idle' });
}

import { create } from 'zustand';
import { keepAlive } from './background';
import { setRadioStopper, useRadioButton } from './leave';
import { randomStation, STATIONS, type Station } from './stations';

export type RadioStatus = 'idle' | 'loading' | 'playing' | 'error';

const LAST_KEY = 'fw_radio_last';
const MUTED_KEY = 'fw_radio_muted';
const VOLUME_KEY = 'fw_radio_volume';
const PIN_KEY = 'fw_radio_pin';
/** A quiet start: a quarter of the phone's volume, raised by hand. */
export const DEFAULT_VOLUME = 0.25;

const read = (key: string): string | null => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};
const write = (key: string, value: string | null) => {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    /* private mode */
  }
};

const readVolume = (): number => {
  const v = Number(read(VOLUME_KEY));
  return read(VOLUME_KEY) !== null && Number.isFinite(v) && v >= 0 && v <= 1 ? v : DEFAULT_VOLUME;
};

/** One audio element for the whole app: the station keeps playing between the feed tabs. */
let audio: HTMLAudioElement | null = null;
/** The phone paused it (a call, another app's sound): it plays again when the app is opened. */
let interrupted = false;
/** The next «pause» event is ours, not the phone's. */
let ours = false;
/** Something else in the app has the sound now (a video, a story): the radio waits for them all. */
const holders = new Set<symbol>();
/** It was playing when the first of them came. */
let heldOn = false;
const HELD_MS = 500;
let heldTimer = 0;

function quiet() {
  if (!audio || audio.paused) return;
  ours = true;
  audio.pause();
}
/** A station picked for the member (on opening or 🔀) that does not answer: try another, a few times. */
let skipsLeft = 0;
/** The stream that failed last (the error event and play() both report it: one skip only). */
let failedSrc = '';

/** This station does not answer: another one if it was picked for the member, else say so. */
function failed(src: string) {
  if (!src || src === failedSrc) return;
  failedSrc = src;
  const { station, play } = useRadio.getState();
  if (skipsLeft > 0 && station) {
    skipsLeft -= 1;
    play(randomStation(station.id));
  } else useRadio.setState({ status: 'error' });
}

interface RadioState {
  station: Station | null;
  status: RadioStatus;
  /** The station heard last time (a different one is offered next time). */
  lastId: string | null;
  /** Turned off by hand (🔇 or ⏸): it does not start by itself next time. */
  muted: boolean;
  /** The browser refused to start the sound before a touch: the next touch starts it. */
  blocked: boolean;
  /** 0 to 1. */
  volume: number;
  /** 📌 The pinned station: «خواطر» opens on it every time, instead of a different one. */
  pinnedId: string | null;
  /** 📌 Pins this station (the one playing if none is given), or lets it go if it is pinned. */
  togglePin: (s?: Station) => void;
  /** Shows a station without playing it. */
  choose: (s: Station) => void;
  /** Plays a station (or the chosen one). */
  play: (s?: Station) => void;
  /** Stops by hand (remembered as muted). */
  pause: () => void;
  /** 🔊 / 🔇 and ▶ / ⏸. */
  toggle: () => void;
  setVolume: (v: number) => void;
}

function element(): HTMLAudioElement {
  if (audio) return audio;
  const a = new Audio();
  a.preload = 'none';
  a.volume = useRadio.getState().volume;
  const set = (status: RadioStatus) => {
    useRadio.setState({ status });
  };
  a.addEventListener('playing', () => {
    skipsLeft = 0;
    interrupted = false;
    ours = false;
    useRadio.setState({ status: 'playing', blocked: false });
  });
  a.addEventListener('waiting', () => {
    if (!a.paused) set('loading');
  });
  a.addEventListener('pause', () => {
    interrupted = !ours;
    ours = false;
    if (useRadio.getState().status !== 'error') set('idle');
  });
  a.addEventListener('error', () => {
    failed(a.getAttribute('src') ?? '');
  });
  // Locked, or in another app: it goes on. A call may have stopped it: carry on once back.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden || !interrupted) return;
    interrupted = false;
    if (a.getAttribute('src') && a.paused && holders.size === 0 && !useRadio.getState().muted)
      useRadio.getState().play();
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
  lastId: read(LAST_KEY),
  muted: read(MUTED_KEY) === '1',
  blocked: false,
  volume: readVolume(),
  pinnedId: read(PIN_KEY),
  togglePin: (s) => {
    const station = s ?? get().station;
    if (!station) return;
    const pinnedId = get().pinnedId === station.id ? null : station.id;
    set({ pinnedId });
    write(PIN_KEY, pinnedId);
  },
  choose: (s) => {
    if (get().station?.id === s.id) return;
    quiet();
    set({ station: s, status: 'idle' });
  },
  play: (s) => {
    const station = s ?? get().station ?? STATIONS[0];
    if (!station) return;
    const a = element();
    const same = a.getAttribute('src') === station.url;
    // Already on air: no new «playing» event will come, so do not wait for one.
    if (same && !a.paused && a.readyState >= 3) {
      set({ station, status: 'playing', lastId: station.id, muted: false });
      return;
    }
    if (!same) a.src = station.url;
    failedSrc = '';
    a.volume = get().volume;
    set({ station, status: 'loading', lastId: station.id, muted: false });
    write(LAST_KEY, station.id);
    write(MUTED_KEY, null);
    lockScreen(station);
    a.play().catch((e: unknown) => {
      const name = e instanceof DOMException ? e.name : '';
      // A newer choice interrupted this one: not an error.
      if (name === 'AbortError') return;
      // No sound before the first touch: wait for it, quietly.
      if (name === 'NotAllowedError') set({ status: 'idle', blocked: true });
      else failed(station.url);
    });
  },
  pause: () => {
    quiet();
    interrupted = false;
    heldOn = false;
    set({ status: 'idle', muted: true, blocked: false });
    write(MUTED_KEY, '1');
  },
  toggle: () => {
    const { status } = get();
    if (status === 'playing' || status === 'loading') get().pause();
    else get().play();
  },
  setVolume: (v) => {
    const volume = Math.min(1, Math.max(0, v));
    if (audio) audio.volume = volume;
    set({ volume });
    write(VOLUME_KEY, String(volume));
  },
}));

/** The pinned station, if it is still on the list. */
export function pinnedStation(): Station | null {
  const { pinnedId } = useRadio.getState();
  return STATIONS.find((s) => s.id === pinnedId) ?? null;
}

/**
 * Opening «خواطر»: the pinned station 📌 if there is one, else a different station from last
 * time; playing at once unless it was turned off by hand. Already playing (back from a post): it
 * carries on.
 */
export function startRadio(): void {
  const { status, lastId, muted, choose, play } = useRadio.getState();
  if (status === 'playing' || status === 'loading' || heldOn) return;
  const pinned = pinnedStation();
  const station = pinned ?? randomStation(lastId);
  if (muted) choose(station);
  else if (holders.size > 0) {
    // Something else is heard now: this one after it.
    choose(station);
    heldOn = true;
  } else {
    // The pinned one is wanted: say it does not answer rather than play another.
    skipsLeft = pinned ? 0 : 3;
    play(station);
  }
}

/** 🔀: another station, and another again if it does not answer. */
export function shuffleRadio(): void {
  const { station, play } = useRadio.getState();
  skipsLeft = 3;
  play(randomStation(station?.id ?? null));
}

/** A station picked from the list: that one, even if it does not answer. */
export function pickStation(s: Station): void {
  skipsLeft = 0;
  useRadio.getState().play(s);
}

/** The browser said «not before a touch»: the next touch, key or scroll tries again. */
export function retryBlockedRadio(target: EventTarget | null): void {
  const { blocked, muted, status, play } = useRadio.getState();
  if (!blocked || muted || status === 'loading' || status === 'playing') return;
  // The 🔊 and ▶ buttons start it themselves.
  if (target instanceof Element && target.closest('[data-radio-control]')) return;
  // Something else is heard: after it.
  if (holders.size > 0) {
    heldOn = true;
    return;
  }
  play();
}

/** Stops the radio and lets the stream go (leaving «خواطر»). */
export function stopRadio(): void {
  interrupted = false;
  heldOn = false;
  useRadio.setState({ blocked: false });
  if (!audio) return;
  quiet();
  audio.removeAttribute('src');
  audio.load();
  useRadio.setState({ status: 'idle' });
}

setRadioStopper(stopRadio);

/**
 * Quiet while something else is heard; call what it returns when that is over. Not remembered as
 * turned off by hand.
 */
export function holdRadio(): () => void {
  const me = Symbol('hold');
  window.clearTimeout(heldTimer);
  if (holders.size === 0 && !heldOn) {
    const { status } = useRadio.getState();
    heldOn = status === 'playing' || status === 'loading';
  }
  holders.add(me);
  quiet();
  return () => {
    if (!holders.delete(me) || holders.size > 0) return;
    // A moment: the next video may start right after this one.
    heldTimer = window.setTimeout(() => {
      if (holders.size > 0 || !heldOn) return;
      heldOn = false;
      useRadio.getState().play();
    }, HELD_MS);
  };
}

/** Any video or voice in the page that plays with sound holds the radio until it stops. */
const heard = new WeakMap<HTMLMediaElement, () => void>();
function listen(e: Event) {
  const m = e.target;
  if (!(m instanceof HTMLMediaElement) || m === audio) return;
  const loud = !m.paused && !m.ended && !m.muted && m.volume > 0;
  const release = heard.get(m);
  if (loud && !release) heard.set(m, holdRadio());
  if (!loud && release) {
    heard.delete(m);
    release();
  }
  if (loud && !release)
    // On the element itself: one that left the page no longer reaches the document.
    for (const type of ['pause', 'ended', 'emptied'] as const)
      m.addEventListener(type, listen, { once: true });
}
for (const type of ['playing', 'volumechange', 'pause', 'ended'])
  document.addEventListener(type, listen, true);

useRadio.subscribe(({ status, station, toggle }) => {
  const on = status === 'playing' || status === 'loading';
  const was = useRadioButton.getState();
  if (was.on !== on || was.toggle !== toggle)
    useRadioButton.setState({ on, toggle, used: was.used || on });
  keepAlive(on ? (station?.name ?? '') : null, () => {
    useRadio.getState().pause();
  });
});

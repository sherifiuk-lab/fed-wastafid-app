import { create } from 'zustand';
import { holdRadio, useRadio } from '../radio/player';
import { AHEAD, BEHIND, netOf, pickActive, preloadOf, windowOf } from './plan';

/**
 * The videos of the feed. One plays at a time, the one in the middle of the screen; the next four
 * are fetched before they come.
 *
 * A few <video> elements are used again for every post. An iPhone lets an element play with sound
 * only after a tap that touched that very element, so the tap on 🔊 allows them all at once, and
 * every video that comes with the scroll is heard without another tap.
 */
export interface FeedVideo {
  /** Where the <video> goes; as big as the picture in the post. */
  host: HTMLElement;
  url: string;
  label: string;
  onSize: (w: number, h: number) => void;
  /** 0 to 1. */
  onTime: (part: number) => void;
}

interface FeedSound {
  /** null: never chosen since the app opened. Silent, as browsers want it before a touch. */
  sound: boolean | null;
  /** The phone refused the sound: silent until the next tap on 🔊. */
  refused: boolean;
}
export const useFeedSound = create<FeedSound>()(() => ({ sound: null, refused: false }));
const heard = () => {
  const { sound, refused } = useFeedSound.getState();
  return sound === true && !refused;
};

const SETTLE_MS = 80;
/** The next ones stop waiting for a video that is slow to start. */
const PATIENCE_MS = 2500;
/** The tabs cover the top of the feed. */
const TABS_PX = 48;

const entries = new Set<FeedVideo>();
const pool: HTMLVideoElement[] = [];
const taken = new Map<FeedVideo, HTMLVideoElement>();
const holds = new Set<symbol>();
let active: FeedVideo | null = null;
let activeAt = 0;
let timer = 0;
let lastY = 0;
let dir: 1 | -1 = 1;
let letRadio: (() => void) | null = null;

const ownerOf = (v: EventTarget | null) => [...taken].find(([, x]) => x === v)?.[0];

function fill() {
  while (pool.length < 1 + AHEAD + BEHIND) {
    const v = document.createElement('video');
    v.loop = true;
    v.muted = true;
    v.playsInline = true;
    v.addEventListener('loadedmetadata', () => {
      if (v.videoWidth > 0) ownerOf(v)?.onSize(v.videoWidth, v.videoHeight);
    });
    v.addEventListener('timeupdate', () => {
      if (v.duration > 0) ownerOf(v)?.onTime(v.currentTime / v.duration);
    });
    // Enough to go on: the next ones may be fetched, and a play cut short is tried again.
    v.addEventListener('canplay', soon);
    pool.push(v);
  }
}

function give(entry: FeedVideo) {
  const used = new Set(taken.values());
  const v = pool.find((x) => !used.has(x));
  if (!v) return;
  taken.set(entry, v);
  v.preload = 'none';
  v.muted = !heard();
  v.setAttribute('aria-label', entry.label);
  v.src = entry.url;
  entry.host.append(v);
}

function takeBack(entry: FeedVideo) {
  const v = taken.get(entry);
  if (!v) return;
  taken.delete(entry);
  entry.onTime(0);
  v.pause();
  v.remove();
  v.removeAttribute('src');
  v.load();
}

function play(v: HTMLVideoElement, tapped = false) {
  v.muted = !heard();
  // In the tap also when it plays already: this is what allows its sound from now on.
  if (!v.paused && !tapped) return;
  v.play().catch((e: unknown) => {
    // Cut short by a load or a fast scroll: the next look at the screen tries again.
    if (!(e instanceof DOMException) || e.name !== 'NotAllowedError' || v.muted) return;
    useFeedSound.setState({ refused: true });
    radio();
    if (active && taken.get(active) === v) play(v);
  });
}

/** The radio waits all the while the feed has the sound, also between two videos. */
function radio() {
  const want = heard() && entries.size > 0;
  if (want && !letRadio) letRadio = holdRadio();
  else if (!want && letRadio) {
    const go = letRadio;
    letRadio = null;
    go();
  }
}

function look() {
  timer = 0;
  if (lastY !== window.scrollY) dir = window.scrollY > lastY ? 1 : -1;
  lastY = window.scrollY;
  const list = [...entries]
    .map((entry) => ({ entry, spot: entry.host.getBoundingClientRect() }))
    .filter((x) => x.spot.height > 0)
    .sort((a, b) => a.spot.top - b.spot.top);
  const spots = list.map((x) => x.spot);
  const bottom = window.innerHeight;
  const on = pickActive(spots, TABS_PX, bottom);
  const next = list[on]?.entry ?? null;
  if (next !== active) {
    active = next;
    activeAt = Date.now();
    window.setTimeout(soon, PATIENCE_MS + SETTLE_MS);
  }
  const wanted = windowOf(spots, on, (TABS_PX + bottom) / 2, dir);
  const keep = new Set(wanted.map((i) => list[i]?.entry));
  for (const entry of [...taken.keys()]) if (!keep.has(entry)) takeBack(entry);
  if (wanted.length > 0) fill();

  const mine = active && taken.get(active);
  const going = !mine || mine.readyState >= 3 || Date.now() - activeAt > PATIENCE_MS;
  const net = netOf(
    (navigator as { connection?: { saveData?: boolean; effectiveType?: string } }).connection,
  );
  const stopped = holds.size > 0 || document.hidden;
  const first = wanted[0] ?? 0;
  for (const i of wanted) {
    const entry = list[i]?.entry;
    if (!entry) continue;
    if (!taken.has(entry)) give(entry);
    const v = taken.get(entry);
    if (!v) continue;
    const ahead = (i - first) * dir;
    const much = preloadOf(ahead < 0 ? AHEAD + 1 : on < 0 ? ahead + 1 : ahead, net, going);
    if (v.preload !== much) v.preload = much;
    if (entry === active && !stopped) play(v);
    else if (!v.paused) v.pause();
  }
}

function soon() {
  if (timer === 0) timer = window.setTimeout(look, SETTLE_MS);
}

let watching: IntersectionObserver | null = null;
function watch(on: boolean) {
  const way = on ? 'addEventListener' : 'removeEventListener';
  window[way]('scroll', soon, { passive: true });
  window[way]('resize', soon);
  document[way]('visibilitychange', soon);
}

/** A video post is in the page; call what it returns when it leaves. */
export function addFeedVideo(entry: FeedVideo): () => void {
  if (typeof IntersectionObserver === 'undefined') return () => undefined;
  if (entries.size === 0) {
    watch(true);
    // Pictures above that load late move the videos without a scroll.
    watching = new IntersectionObserver(soon, { threshold: [0, 0.3, 0.6, 1] });
  }
  entries.add(entry);
  watching?.observe(entry.host);
  radio();
  soon();
  return () => {
    entries.delete(entry);
    watching?.unobserve(entry.host);
    takeBack(entry);
    if (active === entry) active = null;
    if (entries.size === 0) {
      watch(false);
      watching?.disconnect();
      watching = null;
    }
    radio();
    soon();
  };
}

/** Something else fills the screen (reels, stories): the feed waits until what it returns is called. */
export function holdFeed(): () => void {
  const me = Symbol('hold');
  holds.add(me);
  if (active) taken.get(active)?.pause();
  return () => {
    holds.delete(me);
    soon();
  };
}

/** Call straight from a tap: that is what allows the sound. */
export function setFeedSound(sound: boolean): void {
  useFeedSound.setState({ sound, refused: false });
  radio();
  if (sound && entries.size > 0) fill();
  const mine = active && taken.get(active);
  for (const v of pool) {
    v.muted = !sound;
    if (v === mine || !sound) continue;
    // Allowed by this tap, and not heard: stopped before its first moment. Nothing fetched yet
    // to lose: load() allows it too, and fetches no more than `preload` says.
    if (v.readyState >= 2) {
      v.play().catch(() => undefined);
      v.pause();
    } else v.load();
  }
  if (mine && holds.size === 0) play(mine, true);
  else if (mine && sound) mine.load();
}

// The radio was started by hand over the videos: it has the sound now.
useRadio.subscribe(({ status }) => {
  if (letRadio && (status === 'playing' || status === 'loading')) setFeedSound(false);
});

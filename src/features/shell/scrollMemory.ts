import { useEffect, useLayoutEffect, useRef } from 'react';
import { NavigationType, useLocation, useNavigate, useNavigationType } from 'react-router';

/**
 * Where the member was on each page they left. Going back returns to the same post, not to the
 * top: the browser's own way tries before the posts are drawn.
 */
interface Place {
  y: number;
  /** The post at the top of the screen and where it was: posts above it may have changed. */
  post: string | null;
  top: number;
}

const places = new Map<string, Place>();
/** Pictures and posts still arriving move the page for a moment. */
const HOLD_MS = 4000;

const postsOnPage = () => document.querySelectorAll<HTMLElement>('main [data-post]');

function here(): Place {
  for (const el of postsOnPage()) {
    const r = el.getBoundingClientRect();
    // The first one that reaches below the tabs.
    if (r.bottom > 80) return { y: window.scrollY, post: el.dataset.post ?? null, top: r.top };
  }
  return { y: window.scrollY, post: null, top: 0 };
}

/** Moves to the saved place as far as the page allows now. */
function put(place: Place) {
  if (place.post && place.y > 0)
    for (const el of postsOnPage()) {
      if (el.dataset.post !== place.post) continue;
      const by = el.getBoundingClientRect().top - place.top;
      if (Math.abs(by) > 1) window.scrollBy({ top: by, behavior: 'instant' });
      return;
    }
  if (Math.abs(window.scrollY - place.y) > 1)
    window.scrollTo({ top: place.y, behavior: 'instant' });
}

export function useScrollMemory(): void {
  const { key, pathname } = useLocation();
  const how = useNavigationType();
  const current = useRef(key);
  const path = useRef(pathname);
  const moving = useRef(false);

  useEffect(() => {
    if ('scrollRestoration' in window.history) window.history.scrollRestoration = 'manual';
    let timer = 0;
    const save = () => {
      timer = 0;
      if (!moving.current) places.set(current.current, here());
    };
    const onScroll = () => {
      if (!timer) timer = window.setTimeout(save, 100);
    };
    // The tap that leaves, or the phone's back button: exactly where it is now.
    const now = () => {
      window.clearTimeout(timer);
      save();
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('click', now, true);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('click', now, true);
    };
  }, []);

  useLayoutEffect(() => {
    if (current.current === key) return;
    const samePage = path.current === pathname;
    current.current = key;
    path.current = pathname;
    const place = how === NavigationType.Pop ? places.get(key) : undefined;
    if (!place) {
      if (!samePage) window.scrollTo({ top: 0, behavior: 'instant' });
      return;
    }
    moving.current = true;
    const until = performance.now() + HOLD_MS;
    let frame = 0;
    const stop = () => {
      window.cancelAnimationFrame(frame);
      moving.current = false;
      for (const type of TOUCHES) window.removeEventListener(type, stop, true);
    };
    const step = () => {
      put(place);
      if (performance.now() < until) frame = window.requestAnimationFrame(step);
      else stop();
    };
    // The member's finger always wins.
    for (const type of TOUCHES) window.addEventListener(type, stop, true);
    step();
    return stop;
  }, [key, pathname, how]);
}

const TOUCHES = ['pointerdown', 'touchstart', 'wheel', 'keydown'] as const;

/** «رجوع»: the page before in the app, or «الرئيسية» when this one was opened from a link. */
export function useBack(): () => void {
  const navigate = useNavigate();
  return () => {
    const state = window.history.state as { idx?: number } | null;
    if ((state?.idx ?? 0) > 0) void navigate(-1);
    else void navigate('/khawater', { replace: true });
  };
}

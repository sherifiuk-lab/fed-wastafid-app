/** Delay after the page has loaded before the worker may start downloading the app shell. */
export const SETTLE_MS = 5000;

/**
 * Runs `fn` once the page has loaded, a few seconds have passed and the main thread is idle
 * (or after a further 5 s at the latest). Browsers without requestIdleCallback (Safari) use
 * the timer alone.
 */
export function whenSettled(fn: () => void, settleMs = SETTLE_MS): void {
  const afterLoad = () => {
    window.setTimeout(() => {
      if (typeof window.requestIdleCallback === 'function') {
        window.requestIdleCallback(fn, { timeout: 5000 });
      } else {
        fn();
      }
    }, settleMs);
  };
  if (document.readyState === 'complete') afterLoad();
  else window.addEventListener('load', afterLoad, { once: true });
}

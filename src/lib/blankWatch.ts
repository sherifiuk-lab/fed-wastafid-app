import { reportClientError } from './errorLog';

/** How often the screen is checked while the app is in front. */
const CHECK_MS = 4_000;
/** Empty on this many checks in a row (about 8 s) = a white screen, not a page switching. */
const STRIKES = 2;
/** The first check waits for the intro and the first page. */
const FIRST_CHECK_MS = 8_000;
export const BLANK_BOX_ID = 'fw-blank';

/** True when the app drew nothing a member can see in #root. */
export function isBlank(root: HTMLElement): boolean {
  if (root.style.display === 'none') return false; // the old-browser notice is up
  return isEmpty(root);
}

function isEmpty(el: HTMLElement): boolean {
  if (el.childElementCount === 0 && !el.textContent.trim()) return true;
  if (el.textContent.trim()) return false;
  return !el.querySelector('img, svg, video, canvas, input, button');
}

/** What is white: the whole screen, only the page under the header and tabs, or nothing. */
export function blankArea(root: HTMLElement): 'screen' | 'page' | null {
  if (root.style.display === 'none') return null;
  if (isBlank(root)) return 'screen';
  // The header alone used to count as «drawn», so a white page under it was never reported.
  const main = root.querySelector('main');
  return main && isEmpty(main) ? 'page' : null;
}

export interface BlankDetails {
  area: 'screen' | 'page';
  hash: string;
  ready: boolean;
  signedIn: boolean;
  online: boolean;
  serviceWorker: boolean;
}

/** One line for client_errors: what state the app was in when the screen stayed white. */
export function describeBlank(d: BlankDetails): Error {
  const parts = [
    `area=${d.area}`,
    `ready=${String(d.ready)}`,
    `signedIn=${String(d.signedIn)}`,
    `online=${String(d.online)}`,
    `sw=${String(d.serviceWorker)}`,
  ];
  const error = new Error(`Blank screen (${parts.join(' ')})`);
  error.name = 'BlankScreen';
  return error;
}

/** Plain DOM on purpose: it must show even when React itself has stopped. */
function showRescue(): void {
  if (document.getElementById(BLANK_BOX_ID)) return;
  const box = document.createElement('div');
  box.id = BLANK_BOX_ID;
  box.setAttribute('role', 'alertdialog');
  box.style.cssText =
    'position:fixed;inset:0;z-index:2147483646;display:flex;flex-direction:column;align-items:center;' +
    'justify-content:center;gap:12px;padding:24px;background:#fff;color:#111;text-align:center;' +
    'font:16px/1.7 -apple-system,Tahoma,Arial,sans-serif;direction:rtl';
  const btn =
    'display:block;width:100%;max-width:320px;padding:12px;border:0;border-radius:999px;' +
    'font:bold 16px Tahoma,Arial,sans-serif;';
  box.innerHTML =
    '<div style="font-size:44px">🔄</div>' +
    '<h2 style="margin:0;font-size:21px">الصفحة مفتحتش كويس</h2>' +
    '<p style="margin:0;max-width:360px">غالبًا النت كان ضعيف أو في نسخة جديدة من الموقع. دوس «حاول تاني».</p>' +
    `<button id="fw-blank-retry" type="button" style="${btn}background:#008069;color:#fff">حاول تاني</button>` +
    `<a href="/" style="${btn}background:#eee;color:#111;text-decoration:none">افتح الرئيسية</a>`;
  document.body.appendChild(box);
  document.getElementById('fw-blank-retry')?.addEventListener('click', () => {
    window.location.reload();
  });
}

function hideRescue(): void {
  document.getElementById(BLANK_BOX_ID)?.remove();
}

/**
 * Watches for a white screen: the app's code runs but #root, or the page under the header, stays empty (a crash outside the
 * pages, start-up that never finished, a page file that never arrived). Reports it once with
 * the app's state and offers «حاول تاني» instead of leaving the member on a white page.
 */
export function watchForBlankScreen(
  root: HTMLElement,
  details: () => Omit<BlankDetails, 'area' | 'hash' | 'online'>,
): () => void {
  let strikes = 0;
  let reported = false;
  let timer: number | undefined;

  const check = () => {
    timer = undefined;
    if (document.hidden) return; // checked again when the app comes back
    const area = blankArea(root);
    if (!area) {
      strikes = 0;
      hideRescue();
    } else {
      strikes += 1;
      if (strikes >= STRIKES) {
        showRescue();
        if (!reported) {
          reported = true;
          void reportClientError(
            describeBlank({
              ...details(),
              area,
              hash: window.location.hash,
              online: navigator.onLine,
            }),
          );
        }
      }
    }
    timer = window.setTimeout(check, CHECK_MS);
  };

  const onVisible = () => {
    if (document.hidden || timer !== undefined) return;
    timer = window.setTimeout(check, CHECK_MS);
  };
  document.addEventListener('visibilitychange', onVisible);
  timer = window.setTimeout(check, FIRST_CHECK_MS);

  return () => {
    if (timer !== undefined) window.clearTimeout(timer);
    document.removeEventListener('visibilitychange', onVisible);
  };
}

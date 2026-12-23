/** The app offer waits this long after the site or the app opens. */
export const APP_OFFER_AFTER_MS = 5_000;
export const DAY_MS = 86_400_000;

/** Until when a prompt stays away on this device (0: it may show). */
export function quietUntil(key: string): number {
  try {
    return Number(localStorage.getItem(key) ?? '0') || 0;
  } catch {
    return 0;
  }
}

export function stayQuiet(key: string, ms: number): void {
  try {
    localStorage.setItem(key, String(Date.now() + ms));
  } catch {
    // storage blocked: it may ask again next time
  }
}

/** Another sheet (sign-up, ad page…) is open: wait for it to close. */
export const dialogOpen = () => Boolean(document.querySelector('[role="dialog"]'));

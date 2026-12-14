/**
 * The radio is only heard inside «خواطر» (the feed and a post's page). The app shell calls
 * {@link leaveRadio} on every page change; it does nothing until the radio has been loaded.
 */
let stopper: (() => void) | null = null;

export function setRadioStopper(stop: () => void): void {
  stopper = stop;
}

export function isKhawaterPath(pathname: string): boolean {
  return pathname === '/khawater' || pathname.startsWith('/khawater/');
}

export function leaveRadio(pathname: string): void {
  if (!isKhawaterPath(pathname)) stopper?.();
}

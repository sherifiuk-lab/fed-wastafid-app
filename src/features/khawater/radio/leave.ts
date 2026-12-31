import { create } from 'zustand';

/**
 * The radio starts on «الرئيسية» and goes on while the member moves around the app, locks the
 * phone or opens another app. Only a broadcast stops it. The app shell calls {@link leaveRadio}
 * on every page change; it does nothing until the radio has been loaded.
 */
let stopper: (() => void) | null = null;

export function setRadioStopper(stop: () => void): void {
  stopper = stop;
}

export function radioStopsAt(pathname: string, signedIn: boolean): boolean {
  return !signedIn || pathname.startsWith('/live/');
}

export function leaveRadio(pathname: string, signedIn: boolean): void {
  if (radioStopsAt(pathname, signedIn)) stopper?.();
}

/** What the header's button needs, without loading the list of stations with every page. */
export const useRadioButton = create<{
  /** Heard since the app opened: the button stays, to turn it on again. */
  used: boolean;
  on: boolean;
  toggle: () => void;
}>()(() => ({ used: false, on: false, toggle: () => undefined }));

import { Capacitor } from '@capacitor/core';
import { create } from 'zustand';

/** Chrome/Edge/Samsung Internet event that lets the page show the install dialog itself. */
export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

interface InstallState {
  /** Whether the header shows the install button at all. */
  available: boolean;
  deferred: BeforeInstallPromptEvent | null;
  helpOpen: boolean;
  /** Header button: the steps sheet (with the Android app on Android phones) or the dialog. */
  install: () => Promise<void>;
  /** The browser's own install dialog, when it offered one. */
  promptBrowser: () => Promise<void>;
  setHelpOpen: (open: boolean) => void;
}

/** Opened from the home screen (the site added as an app). */
export function isStandalone(): boolean {
  try {
    return (
      window.matchMedia('(display-mode: standalone)').matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true
    );
  } catch {
    return false;
  }
}

export const useInstall = create<InstallState>()((set, get) => ({
  available: !Capacitor.isNativePlatform() && !isStandalone(),
  deferred: null,
  helpOpen: false,
  install: async () => {
    // Android phones: offer the Android app download first (the sheet also has the browser way).
    if (isAndroidWeb()) {
      set({ helpOpen: true });
      return;
    }
    await get().promptBrowser();
  },
  promptBrowser: async () => {
    const { deferred } = get();
    if (!deferred) {
      // iPhone Safari and browsers without the event: show the manual steps.
      set({ helpOpen: true });
      return;
    }
    await deferred.prompt();
    const { outcome } = await deferred.userChoice;
    set({ deferred: null, available: outcome !== 'accepted' });
  },
  setHelpOpen: (helpOpen) => set({ helpOpen }),
}));

/** Call once at startup, before React renders. */
export function listenForInstall(): void {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    useInstall.setState({ deferred: e as BeforeInstallPromptEvent });
  });
  window.addEventListener('appinstalled', () => {
    useInstall.setState({ deferred: null, available: false, helpOpen: false });
  });
}

/** iOS has no install event: Safari's Share → Add to Home Screen is the only way. */
export function isIos(): boolean {
  const ua = navigator.userAgent;
  return /iPad|iPhone|iPod/.test(ua) || (ua.includes('Macintosh') && navigator.maxTouchPoints > 1);
}

/** An Android phone's browser (not the installed app). */
export function isAndroidWeb(): boolean {
  return !Capacitor.isNativePlatform() && /Android/i.test(navigator.userAgent);
}

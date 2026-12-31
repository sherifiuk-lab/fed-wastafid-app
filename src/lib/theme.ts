import { Capacitor } from '@capacitor/core';
import { create } from 'zustand';

/** «الأساسي» is the green of the broadcast; light and dark use Facebook's colours. */
export const THEMES = ['light', 'basic', 'dark', 'device'] as const;
export type Theme = (typeof THEMES)[number];
type Look = Exclude<Theme, 'device'>;

/** Also read by the small script in index.html, before the app starts. */
export const THEME_KEY = 'fw_theme';
/** The browser's bar above the page: --fw-top of each look. */
const BAR: Record<Look, string> = { light: '#ffffff', basic: '#06302a', dark: '#242526' };

const phoneIsDark = () =>
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-color-scheme: dark)').matches;

export function lookOf(theme: Theme, darkPhone: boolean): Look {
  return theme === 'device' ? (darkPhone ? 'dark' : 'light') : theme;
}

function saved(): Theme {
  try {
    const v = localStorage.getItem(THEME_KEY);
    return THEMES.find((x) => x === v) ?? 'basic';
  } catch {
    return 'basic';
  }
}

function paint(theme: Theme) {
  const look = lookOf(theme, phoneIsDark());
  document.documentElement.dataset.theme = look;
  // index.html's stand-in until the styles came.
  document.documentElement.style.background = '';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', BAR[look]);
  void paintNativeBar(look);
}

/** The phone's icons stay white in every look: the strip behind them is --fw-bar. */
async function paintNativeBar(look: Look) {
  if (!Capacitor.isNativePlatform()) return;
  const { StatusBar, Style } = await import('@capacitor/status-bar');
  await StatusBar.setStyle({ style: Style.Dark }).catch(() => undefined);
  if (Capacitor.getPlatform() === 'android')
    await StatusBar.setBackgroundColor({ color: look === 'light' ? '#0866ff' : BAR[look] }).catch(
      () => undefined,
    );
}

export const useTheme = create<{ theme: Theme; setTheme: (t: Theme) => void }>()((set) => ({
  theme: saved(),
  setTheme: (theme) => {
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {
      /* private mode: until the app closes */
    }
    set({ theme });
    paint(theme);
  },
}));

/** Paints the chosen look, and follows the phone while it is «وضع الجهاز». */
export function startTheme(): void {
  paint(useTheme.getState().theme);
  if (typeof window.matchMedia !== 'function') return;
  const phone = window.matchMedia('(prefers-color-scheme: dark)');
  // Safari 13 and older know addListener only: they follow at the next opening.
  if (typeof phone.addEventListener !== 'function') return;
  phone.addEventListener('change', () => {
    if (useTheme.getState().theme === 'device') paint('device');
  });
}

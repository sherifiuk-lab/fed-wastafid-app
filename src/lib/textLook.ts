import { create } from 'zustand';

/**
 * The typeface and size of the whole app, picked in «شجرتي» («⋮» ← «الخط وحجم الكلام»). The files
 * and names are in styles/fonts.css; the phone downloads only the one in use. Kept on the phone.
 */
export const FONTS = [
  'app',
  'cairo',
  'tajawal',
  'almarai',
  'plex',
  'readex',
  'kufi',
  'changa',
  'messiri',
  'baloo',
  'naskh',
] as const;
export type FontId = (typeof FONTS)[number];

export const SIZES = ['s', 'm', 'l', 'xl'] as const;
export type SizeId = (typeof SIZES)[number];

/** Also read by the small script in index.html, before the app starts. */
export const FONT_KEY = 'fw_font';
export const SIZE_KEY = 'fw_text_size';

function saved<T extends string>(key: string, all: readonly T[], usual: T): T {
  try {
    const v = localStorage.getItem(key);
    return all.find((x) => x === v) ?? usual;
  } catch {
    return usual;
  }
}

function save(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* private mode: until the app closes */
  }
}

function paint(font: FontId, size: SizeId) {
  const d = document.documentElement.dataset;
  if (font === 'app') delete d.font;
  else d.font = font;
  if (size === 'm') delete d.size;
  else d.size = size;
}

export const useTextLook = create<{
  font: FontId;
  size: SizeId;
  setFont: (f: FontId) => void;
  setSize: (s: SizeId) => void;
}>()((set, get) => ({
  font: saved(FONT_KEY, FONTS, 'app'),
  size: saved(SIZE_KEY, SIZES, 'm'),
  setFont: (font) => {
    save(FONT_KEY, font);
    set({ font });
    paint(font, get().size);
  },
  setSize: (size) => {
    save(SIZE_KEY, size);
    set({ size });
    paint(get().font, size);
  },
}));

export function startTextLook(): void {
  const { font, size } = useTextLook.getState();
  paint(font, size);
}

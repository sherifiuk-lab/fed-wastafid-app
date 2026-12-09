/** Colour cards for short posts: 8 fixed gradients, or two random colours from 🎲. */
export const PRESETS: Record<string, [string, string]> = {
  g1: ['#00806a', '#004d40'],
  g2: ['#c4410c', '#c2255c'],
  g3: ['#6741d9', '#1c5d8f'],
  g4: ['#b35900', '#a33a0a'],
  g5: ['#1f2933', '#3e4c59'],
  g6: ['#0b7285', '#5f3dc4'],
  g7: ['#c2255c', '#6741d9'],
  g8: ['#2b7a3b', '#1864ab'],
};
export const PRESET_KEYS = Object.keys(PRESETS);

/** Short enough for a colour card (the server checks the same limit). */
export const CARD_LIMIT = 130;

const RANDOM = /^#[0-9a-f]{6},#[0-9a-f]{6}$/;

export const isBg = (bg: string | null | undefined): bg is string =>
  Boolean(bg && (bg in PRESETS || RANDOM.test(bg)));

/** CSS background for a stored value, or null for plain text. */
export function bgCss(bg: string | null | undefined): string | null {
  if (!isBg(bg)) return null;
  const [a, b] = PRESETS[bg] ?? (bg.split(',') as [string, string]);
  return `linear-gradient(135deg, ${a}, ${b})`;
}

const hex = (h: number, s: number, l: number) => {
  // HSL → #rrggbb
  const k = (n: number) => (n + h / 30) % 12;
  const a = (s / 100) * Math.min(l / 100, 1 - l / 100);
  const f = (n: number) =>
    Math.round(255 * (l / 100 - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)))))
      .toString(16)
      .padStart(2, '0');
  return `#${f(0)}${f(8)}${f(4)}`;
};

/** 🎲: two related hues, darkened until white text reads well on both (contrast ≥ 4.5). */
export function randomBg(rand: () => number = Math.random): string {
  const h = Math.floor(rand() * 360);
  const shift = 30 + Math.floor(rand() * 50);
  const s = 60 + Math.floor(rand() * 25);
  const dark = (hue: number, l: number) => {
    let c = hex(hue, s, l);
    while (1.05 / (luminance(c) + 0.05) < 4.5 && l > 10) c = hex(hue, s, (l -= 2));
    return c;
  };
  return `${dark(h, 40 + Math.floor(rand() * 8))},${dark((h + shift) % 360, 30 + Math.floor(rand() * 8))}`;
}

/** Relative luminance (WCAG) of a #rrggbb colour. */
export function luminance(color: string): number {
  const c = [1, 3, 5].map((i) => {
    const v = parseInt(color.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}

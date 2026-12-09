import { describe, expect, it } from 'vitest';
import { bgCss, isBg, luminance, PRESETS, randomBg } from './backgrounds';
import { suggestEmoji, tidyText } from './tidy';

describe('tidyText', () => {
  it('shortens stretched letters and repeated marks', () => {
    expect(tidyText('حلووووووو جداااااا!!!!!')).toBe('حلووو جدااا!!');
    expect(tidyText('ســـــلام')).toBe('سلام');
  });
  it('fixes spaces around marks and lines', () => {
    expect(tidyText('  الصبح   بدري ،وكوباية شاي .  \n\n\n\n  الحمد لله  ')).toBe(
      'الصبح بدري، وكوباية شاي.\n\nالحمد لله',
    );
  });
  it('keeps the words as they are', () => {
    expect(tidyText('النهارده اتعلمت إن الابتسامة ببلاش')).toBe(
      'النهارده اتعلمت إن الابتسامة ببلاش',
    );
  });
});

describe('suggestEmoji', () => {
  it('suggests emoji from the words, not ones already there', () => {
    expect(suggestEmoji('الصبح بدري وكوباية شاي')).toEqual(['☕', '🌞']);
    expect(suggestEmoji('شاي ☕')).toEqual([]);
  });
});

describe('backgrounds', () => {
  it('accepts presets and random pairs only', () => {
    expect(isBg('g1')).toBe(true);
    expect(isBg('#00ff00,#0000ff')).toBe(true);
    expect(isBg('red')).toBe(false);
    expect(bgCss('g9')).toBeNull();
  });
  it('every preset keeps white text readable', () => {
    for (const pair of Object.values(PRESETS))
      for (const c of pair) expect(1.05 / (luminance(c) + 0.05)).toBeGreaterThanOrEqual(4.5);
  });
  it('🎲 colours are always dark enough for white text', () => {
    let seed = 1;
    const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
    for (let i = 0; i < 300; i++) {
      const bg = randomBg(rand);
      expect(isBg(bg)).toBe(true);
      for (const c of bg.split(',')) {
        // Contrast with white ≥ 4.5:1.
        expect(1.05 / (luminance(c) + 0.05)).toBeGreaterThanOrEqual(4.5);
      }
    }
  });
});

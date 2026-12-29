import { describe, expect, it } from 'vitest';
import { bgCss, isBg, luminance, PRESETS, randomBg } from './backgrounds';
import { clampRatio, frameFit, isTall, photoCrop } from './photo';
import { randomStation, GROUPS, STATIONS } from './radio/stations';
import { postShareLink, shareApp, shareSnippet } from './share';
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

describe('photoCrop', () => {
  it('keeps shapes between 4:5 and 1.91:1 and scales to 1080 wide', () => {
    expect(photoCrop(3000, 3000)).toEqual({
      sx: 0,
      sy: 0,
      sw: 3000,
      sh: 3000,
      width: 1080,
      height: 1080,
    });
    expect(photoCrop(4000, 3000)).toMatchObject({ sx: 0, sy: 0, width: 1080, height: 810 });
  });
  it('keeps a tall phone photo or flyer whole', () => {
    const c = photoCrop(1080, 1920);
    expect(c).toMatchObject({ sx: 0, sy: 0, sw: 1080, sh: 1920, width: 1080, height: 1920 });
  });
  it('trims only a very long strip, evenly from both ends', () => {
    expect(photoCrop(1000, 4000)).toMatchObject({ sx: 0, sw: 1000, sh: 1778, sy: 1111 });
    expect(photoCrop(4000, 1000)).toMatchObject({ sy: 0, sh: 1000, sw: 3000, sx: 500 });
  });
  it('never makes a small photo bigger', () => {
    expect(photoCrop(600, 600)).toMatchObject({ width: 600, height: 600 });
  });
  it('clamps the shape shown in the feed', () => {
    expect(clampRatio(1, 3)).toBe(0.8);
    expect(clampRatio(5, 1)).toBe(1.91);
    expect(clampRatio(4, 3)).toBeCloseTo(4 / 3);
    expect(clampRatio(0, 0)).toBe(1);
  });
  it('fills the frame when little is cut, else shows the photo whole', () => {
    expect(frameFit(1080, 1080)).toEqual({ ratio: 1, fit: 'cover' });
    expect(frameFit(1080, 1350)).toEqual({ ratio: 0.8, fit: 'cover' });
    // 3:4 in a 4:5 frame: about 6% cut, still filled.
    expect(frameFit(900, 1200).fit).toBe('cover');
    // A 9:16 flyer in a 4:5 frame would lose 30%: shown whole.
    expect(frameFit(1080, 1920)).toEqual({ ratio: 0.8, fit: 'contain' });
    expect(frameFit(4000, 1000).fit).toBe('contain');
    expect(frameFit(0, 0)).toEqual({ ratio: 1, fit: 'cover' });
  });
});

describe('isTall', () => {
  it('tells a reel from a wide or square video', () => {
    expect(isTall(720, 1280)).toBe(true);
    expect(isTall(1024, 576)).toBe(false);
    expect(isTall(1080, 1080)).toBe(false);
    expect(isTall(900, 1200)).toBe(false);
    expect(isTall(0, 0)).toBe(true);
  });
});

describe('post sharing', () => {
  it('links to the post with my personal code', () => {
    // /p/<id>: Facebook and WhatsApp see the post itself (functions/p/[id].ts).
    expect(postShareLink('https://fed.example/', '01012345678', 'abc')).toBe(
      'https://fed.example/p/abc?r=gqq2xa&v=2',
    );
    expect(postShareLink('https://x.dev/app/', '01012345678', 'abc')).toBe(
      'https://x.dev/app/p/abc?r=gqq2xa&v=2',
    );
  });
  it('shares the start of the words on one line', () => {
    expect(shareSnippet('  سطر أول\n\nسطر تاني  ')).toBe('سطر أول سطر تاني');
    expect(shareSnippet('ا'.repeat(150))).toBe(`${'ا'.repeat(100)}…`);
    expect(shareSnippet('')).toBe('');
  });
  it('knows the app picked on Android, and says so when it does not', () => {
    expect(shareApp('com.whatsapp.w4b')).toBe('whatsapp');
    expect(shareApp('com.example.notes')).toBe('other');
    expect(shareApp('')).toBe('unknown');
    expect(shareApp(undefined)).toBe('unknown');
  });
});

describe('«إذاعاتي» stations', () => {
  it('has 50 stations, each https, in a known group, with its own id and address', () => {
    expect(STATIONS).toHaveLength(50);
    expect(new Set(STATIONS.map((s) => s.id)).size).toBe(50);
    expect(new Set(STATIONS.map((s) => s.url)).size).toBe(50);
    for (const s of STATIONS) {
      expect(s.url).toMatch(/^https:\/\//);
      expect(GROUPS).toContain(s.group);
    }
  });
  it('never offers the station heard last time', () => {
    for (let i = 0; i < 200; i++) expect(randomStation('s07').id).not.toBe('s07');
    expect(randomStation('s01', () => 0).id).toBe('s02');
    expect(randomStation(null, () => 0.9999).id).toBe('s50');
  });
});

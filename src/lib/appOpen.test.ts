import { describe, expect, it } from 'vitest';
import { platformName, sentMark } from './appOpen';

describe('app open report', () => {
  it('names the platform', () => {
    expect(platformName('android', false)).toBe('android');
    expect(platformName('ios', true)).toBe('ios');
    expect(platformName('web', true)).toBe('pwa');
    expect(platformName('web', false)).toBe('web');
  });

  it('sends once a day per version', () => {
    const day = new Date('2026-12-12T18:00:00Z');
    expect(sentMark('7858b5f', day)).toBe('7858b5f|2026-12-12');
    expect(sentMark('7858b5f', new Date('2026-12-13T01:00:00Z'))).not.toBe(
      sentMark('7858b5f', day),
    );
    expect(sentMark('abc1234', day)).not.toBe(sentMark('7858b5f', day));
  });
});

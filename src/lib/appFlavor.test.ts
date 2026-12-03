import { describe, expect, it } from 'vitest';
import { parseFlavor } from './appFlavor';

describe('parseFlavor', () => {
  it.each([
    ['1.0.7-site+push.n1', { channel: 'site', push: true, nativeLevel: 1 }],
    ['1.0.7-play+push.n2', { channel: 'play', push: true, nativeLevel: 2 }],
    ['1.0.7-site.n1', { channel: 'site', push: false, nativeLevel: 1 }],
    ['1.0', { channel: null, push: false, nativeLevel: null }],
    ['1.0.3', { channel: null, push: false, nativeLevel: null }],
  ])('%s', (name, flavor) => {
    expect(parseFlavor(name)).toEqual(flavor);
  });
});

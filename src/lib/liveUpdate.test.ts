import { describe, expect, it } from 'vitest';
import {
  AWAY_MS,
  awayLongEnough,
  bundleDir,
  returnRoute,
  sha256Hex,
  shouldDownload,
  toBase64,
  type LiveManifest,
} from './liveUpdate';

const manifest = (version: string, nativeLevel = 1): LiveManifest => ({
  version,
  nativeLevel,
  files: [{ path: 'index.html', size: 1, sha256: 'x' }],
});

describe('live updates', () => {
  it('downloads only a different build made for the same native plugins', () => {
    expect(shouldDownload(manifest('b'), 'a', 1, [])).toBe(true);
    expect(shouldDownload(manifest('a'), 'a', 1, [])).toBe(false);
    expect(shouldDownload(manifest('b', 2), 'a', 1, [])).toBe(false);
    expect(shouldDownload(manifest('b'), 'a', 1, ['b'])).toBe(false);
    expect(shouldDownload({ ...manifest('b'), files: [] }, 'a', 1, [])).toBe(false);
  });

  it('keeps folder names safe', () => {
    expect(bundleDir('abc123')).toBe('live/abc123');
    expect(bundleDir('../../x y')).toBe('live/....xy');
  });

  it('hashes and encodes files', async () => {
    const data = new TextEncoder().encode('فيد').buffer;
    expect(await sha256Hex(new TextEncoder().encode('abc').buffer)).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
    expect(atob(toBase64(data))).toBe(String.fromCharCode(...new Uint8Array(data)));
  });

  it('switches only after a real absence, not a trip to the photo picker or WhatsApp', () => {
    const now = 1_000_000_000;
    expect(awayLongEnough(null, now)).toBe(false);
    expect(awayLongEnough(now - 20_000, now)).toBe(false);
    expect(awayLongEnough(now - AWAY_MS, now)).toBe(true);
  });

  it('opens the same page again after the switch', () => {
    const now = 1_000_000_000;
    expect(returnRoute({ hash: '#/tree', at: now - 60_000 }, now)).toBe('#/tree');
    expect(returnRoute({ hash: '#/u/3f2a-11', at: now }, now)).toBe('#/u/3f2a-11');
    expect(returnRoute({ hash: '#/tree', at: now - 31 * 60_000 }, now)).toBeNull();
    expect(returnRoute({ hash: 'javascript:alert(1)', at: now }, now)).toBeNull();
    expect(returnRoute({ hash: '#/', at: now }, now)).toBeNull();
    expect(returnRoute(null, now)).toBeNull();
  });
});

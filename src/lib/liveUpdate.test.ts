import { describe, expect, it } from 'vitest';
import { bundleDir, sha256Hex, shouldDownload, toBase64, type LiveManifest } from './liveUpdate';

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
});

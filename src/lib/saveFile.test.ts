import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { saveFile, shareFile } from './saveFile';

const m = vi.hoisted(() => ({
  native: true,
  writeFile: vi.fn(),
  downloadFile: vi.fn(),
  share: vi.fn(),
}));
vi.mock('@capacitor/core', () => ({
  Capacitor: { isNativePlatform: () => m.native, getPlatform: () => 'android' },
}));
vi.mock('@capacitor/filesystem', () => ({
  Directory: { Cache: 'CACHE', ExternalStorage: 'EXTERNAL_STORAGE' },
  Filesystem: {
    writeFile: m.writeFile,
    downloadFile: m.downloadFile,
    getUri: ({ path }: { path: string }) => Promise.resolve({ uri: `file:///${path}` }),
  },
}));
vi.mock('@capacitor/share', () => ({ Share: { share: m.share } }));

const png = new Blob(['x'], { type: 'image/png' });

beforeEach(() => {
  m.native = true;
  for (const f of [m.writeFile, m.downloadFile, m.share]) f.mockReset().mockResolvedValue({});
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe('saveFile in the Android app', () => {
  it('writes a picture to Downloads under a name of its own', async () => {
    expect(await saveFile(png, 'prize.png')).toBe('saved');
    expect(m.writeFile).toHaveBeenCalledExactlyOnceWith({
      path: expect.stringMatching(/^Download\/prize-\d+\.png$/) as string,
      directory: 'EXTERNAL_STORAGE',
      data: 'eA==',
    });
    expect(m.share).not.toHaveBeenCalled();
  });

  it('opens the phone sheet when Downloads is refused', async () => {
    m.writeFile.mockRejectedValueOnce(new Error('denied'));
    expect(await saveFile(png, 'prize.png')).toBe('shared');
    expect(m.share).toHaveBeenCalledWith({
      files: [expect.stringMatching(/prize-\d+\.png$/) as string],
    });
  });

  it('lets the phone fetch a video by its address', async () => {
    expect(await saveFile('https://x.test/a.mp4', 'v.mp4')).toBe('saved');
    expect(m.downloadFile).toHaveBeenCalledWith(
      expect.objectContaining({ url: 'https://x.test/a.mp4', directory: 'EXTERNAL_STORAGE' }),
    );
  });

  it('closing the sheet is fine; any other failure is told', async () => {
    m.share.mockRejectedValueOnce(new Error('Share canceled'));
    expect(await shareFile(png, 'prize.png')).toBe('shared');
    m.share.mockRejectedValueOnce(new Error('boom'));
    await expect(shareFile(png, 'prize.png')).rejects.toThrow('boom');
  });
});

describe('saveFile on the web', () => {
  it('downloads, without the share sheet', async () => {
    m.native = false;
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => undefined);
    expect(await saveFile('https://x.test/a.mp4', 'v.mp4', '/api/a')).toBe('saved');
    expect((click.mock.contexts[0] as HTMLAnchorElement).getAttribute('href')).toBe('/api/a');
    expect(m.share).not.toHaveBeenCalled();
  });
});

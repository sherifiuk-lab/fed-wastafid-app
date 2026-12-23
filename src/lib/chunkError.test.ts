import { describe, expect, it, vi } from 'vitest';

vi.mock('./errorLog', () => ({ reportClientError: vi.fn(() => Promise.resolve()) }));
import { failedFile, isChunkLoadError, loadPage } from './chunkError';
import { firstName, initial } from './format';

describe('isChunkLoadError', () => {
  it('spots a missing page file after an update', () => {
    expect(
      isChunkLoadError(new TypeError('Failed to fetch dynamically imported module: /assets/x.js')),
    ).toBe(true);
    expect(isChunkLoadError(new TypeError('Importing a module script failed.'))).toBe(true);
    expect(
      isChunkLoadError(new TypeError("'text/html' is not a valid JavaScript MIME type.")),
    ).toBe(true);
  });
  it('leaves other crashes alone', () => {
    expect(
      isChunkLoadError(new TypeError("Cannot read properties of undefined (reading 'trim')")),
    ).toBe(false);
  });
});

describe('loadPage', () => {
  const file = `${window.location.origin}/assets/RewardsPage-abc.js`;
  const broken = new TypeError(`Failed to fetch dynamically imported module: ${file}`);

  it('asks for a broken file again under a new address', async () => {
    const again = vi.fn(() => Promise.resolve('page'));
    expect(await loadPage(() => Promise.reject(broken), again)).toBe('page');
    expect(again).toHaveBeenCalledWith(expect.stringMatching(/RewardsPage-abc\.js\?r=\w+$/));
  });
  it('gives up with the first error when that fails too, and ignores other crashes', async () => {
    const again = vi.fn(() => Promise.reject(new Error('still broken')));
    await expect(loadPage(() => Promise.reject(broken), again)).rejects.toBe(broken);
    const other = new Error('x is undefined');
    await expect(loadPage(() => Promise.reject(other), again)).rejects.toBe(other);
    expect(again).toHaveBeenCalledTimes(1);
  });
  it('never loads code from another site', () => {
    expect(failedFile(new TypeError('Failed: https://evil.test/assets/x.js'))).toBeNull();
  });
});

describe('names that are missing', () => {
  it('does not crash', () => {
    expect(initial(undefined)).toBe('ف');
    expect(firstName(null)).toBe('');
  });
});

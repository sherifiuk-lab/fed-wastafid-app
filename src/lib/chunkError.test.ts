import { describe, expect, it } from 'vitest';
import { isChunkLoadError } from './chunkError';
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

describe('names that are missing', () => {
  it('does not crash', () => {
    expect(initial(undefined)).toBe('ف');
    expect(firstName(null)).toBe('');
  });
});

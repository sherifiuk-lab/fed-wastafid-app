import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';
import '@/i18n';

afterEach(() => {
  cleanup();
  // Cloudflare function tests run in plain Node (no browser storage).
  if (typeof localStorage !== 'undefined') localStorage.clear();
});

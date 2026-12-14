import { defineConfig, devices } from '@playwright/test';

const PORT = 4173;

// Chromium only (also emulating the iPhone viewport); WebKit is checked on real devices (HANDOFF §12).
export default defineConfig({
  testDir: 'e2e',
  outputDir: 'test-results',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://127.0.0.1:${String(PORT)}`,
    locale: 'ar-EG',
    trace: 'off',
    // The PWA service worker would bypass page.route() mocks; it is checked in pwa.spec.ts.
    serviceWorkers: 'block',
    // Chromium sometimes blocks sound before a touch and sometimes not: allow it always, and let
    // the tests that need a phone's «touch first» say so themselves.
    launchOptions: { args: ['--autoplay-policy=no-user-gesture-required'] },
  },
  projects: [
    { name: 'pixel-7', use: { ...devices['Pixel 7'] } },
    { name: 'iphone-15', use: { ...devices['iPhone 15'], browserName: 'chromium' } },
    {
      name: 'galaxy-a-small',
      use: { ...devices['Galaxy S8'], viewport: { width: 360, height: 740 } },
    },
  ],
  webServer: {
    command: `npx vite build --mode e2e --outDir dist-e2e && npx vite preview --mode e2e --outDir dist-e2e --host 127.0.0.1 --port ${String(PORT)} --strictPort`,
    url: `http://127.0.0.1:${String(PORT)}`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});

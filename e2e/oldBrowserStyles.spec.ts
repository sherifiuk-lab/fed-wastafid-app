import { expect, test } from '@playwright/test';

// Browsers without CSS cascade layers (Chrome / Android WebView < 99, iOS Safari < 15.4, Samsung
// Internet < 18) drop every rule inside @layer: the built stylesheet must carry none.
test('the stylesheet works without CSS cascade layers', async ({ page }) => {
  await page.goto('/');
  const href = await page.locator('link[rel="stylesheet"]').first().getAttribute('href');
  expect(href).toBeTruthy();
  const css = await (await page.request.get(new URL(href ?? '', page.url()).href)).text();
  expect(css.length).toBeGreaterThan(10_000);
  expect(css).not.toContain('@layer');
});
